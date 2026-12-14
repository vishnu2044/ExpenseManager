import crypto from 'node:crypto';
import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import { initDb, pool, seedDefaultCategoriesForUser } from './db.js';
import {
  generateWithFallback,
  getModelAvailability,
  isGeminiConfigured,
} from './gemini.js';
import {
  chatWithGroq,
  getGroqModelAvailability,
  isGroqConfigured,
} from './groq.js';

dotenv.config({ path: new URL('./.env', import.meta.url) });

const app = express();
const PORT = Number(process.env.PORT) || 3001;

app.use(cors());
app.use(express.json());

let dbInitPromise = null;
app.use(async (_req, _res, next) => {
  try {
    if (!dbInitPromise) {
      dbInitPromise = initDb().catch((err) => {
        dbInitPromise = null;
        throw err;
      });
    }
    await dbInitPromise;
    next();
  } catch (err) {
    next(err);
  }
});

const VALID_TYPES = new Set(['income', 'expense']);
const VALID_MODES = new Set(['upi', 'cash', 'card', 'net_banking']);
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function getAuthSecret() {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  const fallback = process.env.DATABASE_URL || 'expense-tracker-dev-secret';
  return crypto.createHash('sha256').update(fallback).digest('hex');
}

function normalizePhone(raw) {
  const cleaned = String(raw ?? '').replace(/[\s()-]/g, '');
  const hasPlus = cleaned.startsWith('+');
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) return null;
  return hasPlus ? `+${digits}` : digits;
}

function isValidPin(raw) {
  return /^\d{4,6}$/.test(String(raw ?? ''));
}

function hashPin(pin, salt) {
  return crypto.scryptSync(String(pin), salt, 64).toString('hex');
}

function verifyPin(pin, salt, expectedHex) {
  const actual = Buffer.from(hashPin(pin, salt), 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function signAuthToken(userId) {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, exp: Date.now() + TOKEN_TTL_MS }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAuthToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!Number.isInteger(parsed.uid) || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed.uid;
  } catch {
    return null;
  }
}

function mapUser(row) {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    monthlyBudgetPaise:
      row.monthly_budget_paise !== null && row.monthly_budget_paise !== undefined
        ? Number(row.monthly_budget_paise)
        : null,
    salaryPaise:
      row.salary_paise !== null && row.salary_paise !== undefined
        ? Number(row.salary_paise)
        : null,
    salaryDay:
      row.salary_day !== null && row.salary_day !== undefined
        ? Number(row.salary_day)
        : null,
    lastSalaryMonth: row.last_salary_month ?? null,
    biometricEnabled: Boolean(row.biometric_enabled),
    createdAt: row.created_at,
  };
}

async function ensureAutoSalaryForUser(userRow, todayStr) {
  if (!userRow) return;
  const preSalary = userRow.salary_paise !== null && userRow.salary_paise !== undefined ? Number(userRow.salary_paise) : 0;
  const preDay = userRow.salary_day !== null && userRow.salary_day !== undefined ? Number(userRow.salary_day) : 0;
  if (preSalary <= 0 || preDay < 1) return;

  const todayIso = isValidIsoDate(String(todayStr ?? ''))
    ? String(todayStr)
    : new Date().toISOString().slice(0, 10);
  const currentMonth = todayIso.slice(0, 7);
  if (userRow.last_salary_month === currentMonth) return;

  const todayDay = Number(todayIso.slice(8, 10));
  const [y0, m0] = currentMonth.split('-').map(Number);
  const maxDay0 = new Date(Date.UTC(y0, m0, 0)).getUTCDate();
  if (todayDay < Math.min(preDay, maxDay0)) return;

  const userId = userRow.id;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const uRes = await client.query(
      'SELECT id, salary_paise, salary_day, last_salary_month FROM users WHERE id = $1 FOR UPDATE',
      [userId]
    );
    if (uRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return;
    }
    const u = uRes.rows[0];
    const salaryPaise = u.salary_paise !== null ? Number(u.salary_paise) : 0;
    const salaryDay = u.salary_day !== null ? Number(u.salary_day) : 0;

    if (salaryPaise <= 0 || salaryDay < 1 || u.last_salary_month === currentMonth) {
      await client.query('ROLLBACK');
      return;
    }

    const [y, m] = currentMonth.split('-').map(Number);
    const maxDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const clampedDay = Math.min(salaryDay, maxDay);

    if (todayDay < clampedDay) {
      await client.query('ROLLBACK');
      return;
    }

    const salaryDate = `${currentMonth}-${String(clampedDay).padStart(2, '0')}`;

    // Find or create Salary income category
    let catId = null;
    const catRes = await client.query(
      `SELECT id FROM categories
       WHERE user_id = $1 AND type = 'income' AND LOWER(name) = 'salary'
       LIMIT 1`,
      [userId]
    );
    if (catRes.rows.length > 0) {
      catId = catRes.rows[0].id;
    } else {
      const insCat = await client.query(
        `INSERT INTO categories (user_id, name, type, icon, color, is_default)
         VALUES ($1, 'Salary', 'income', 'briefcase', '#10b981', TRUE)
         RETURNING id`,
        [userId]
      );
      catId = insCat.rows[0].id;
    }

    await client.query(
      `INSERT INTO transactions (user_id, type, amount_paise, date, category_id, payment_mode, note)
       VALUES ($1, 'income', $2, $3::date, $4, 'net_banking', 'Monthly Salary (Auto)')`,
      [userId, salaryPaise, salaryDate, catId]
    );

    await client.query(
      'UPDATE users SET last_salary_month = $1, updated_at = NOW() WHERE id = $2',
      [currentMonth, userId]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.warn('ensureAutoSalaryForUser warning:', err.message);
  } finally {
    client.release();
  }
}

async function requireAuth(req, res, next) {
  try {
    const header = String(req.headers.authorization ?? '');
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const userId = verifyAuthToken(token);
    if (!userId) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [userId]);
    if (rows.length === 0) {
      return res.status(401).json({ error: 'Session expired. Please sign in again.' });
    }
    req.user = rows[0];
    next();
  } catch (err) {
    next(err);
  }
}

function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isValidMonthKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) return false;
  const [, m] = value.split('-').map(Number);
  return m >= 1 && m <= 12;
}

function getPreviousMonthKey(yyyyMm) {
  const [y, m] = yyyyMm.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 2, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

function parseTransactionPayload(body) {
  const type = String(body?.type ?? '');
  const amountPaise = Number(body?.amountPaise);
  const date = String(body?.date ?? '');
  const categoryId = Number(body?.categoryId);
  const paymentMode = String(body?.paymentMode ?? '');
  const note = String(body?.note ?? '').trim();

  if (
    !VALID_TYPES.has(type) ||
    !Number.isInteger(amountPaise) ||
    amountPaise <= 0 ||
    !isValidIsoDate(date) ||
    !Number.isInteger(categoryId) ||
    categoryId <= 0 ||
    !VALID_MODES.has(paymentMode)
  ) {
    return null;
  }

  return { type, amountPaise, date, categoryId, paymentMode, note };
}

async function validateCategoryForType(userId, categoryId, type) {
  const { rows } = await pool.query(
    'SELECT id, type FROM categories WHERE id = $1 AND user_id = $2',
    [categoryId, userId]
  );
  if (rows.length === 0) return { status: 404, error: 'Category not found' };
  if (rows[0].type !== type) {
    return { status: 400, error: 'Category type does not match transaction type' };
  }
  return null;
}

async function fetchTransactionById(userId, id) {
  const { rows } = await pool.query(
    `SELECT t.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color
     FROM transactions t
     JOIN categories c ON c.id = t.category_id
     WHERE t.id = $1 AND t.user_id = $2`,
    [id, userId]
  );
  return rows[0] ? mapTransaction(rows[0]) : null;
}

function mapCategory(row) {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    icon: row.icon,
    color: row.color,
    isDefault: row.is_default,
    isArchived: row.is_archived,
    transactionCount: row.transaction_count !== undefined ? Number(row.transaction_count) : undefined,
    createdAt: row.created_at,
  };
}

function mapTransaction(row) {
  return {
    id: row.id,
    type: row.type,
    amountPaise: Number(row.amount_paise),
    date: typeof row.date === 'string' ? row.date.slice(0, 10) : row.date.toISOString().slice(0, 10),
    categoryId: row.category_id,
    categoryName: row.category_name,
    categoryIcon: row.category_icon,
    categoryColor: row.category_color,
    paymentMode: row.payment_mode,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Auth & Profiles
app.post('/api/auth/register', async (req, res) => {
  const client = await pool.connect();
  try {
    const name = String(req.body?.name ?? '').trim();
    const phone = normalizePhone(req.body?.phone);
    const pin = String(req.body?.pin ?? '');
    const biometricEnabled = Boolean(req.body?.biometricEnabled);
    const rawBudget = req.body?.monthlyBudgetPaise;
    const monthlyBudgetPaise =
      rawBudget === undefined || rawBudget === null || rawBudget === ''
        ? null
        : Number(rawBudget);

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters' });
    }
    if (!phone) {
      return res.status(400).json({ error: 'Enter a valid 10 to 15 digit mobile number' });
    }
    if (!isValidPin(pin)) {
      return res.status(400).json({ error: 'PIN must be 4 to 6 digits' });
    }
    if (
      monthlyBudgetPaise !== null &&
      (!Number.isInteger(monthlyBudgetPaise) || monthlyBudgetPaise <= 0)
    ) {
      return res.status(400).json({ error: 'Monthly budget must be greater than zero' });
    }

    const existing = await client.query('SELECT id FROM users WHERE phone = $1', [phone]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'An account with this mobile number already exists' });
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const pinHash = hashPin(pin, salt);

    await client.query('BEGIN');
    const userCountRes = await client.query('SELECT COUNT(*)::int AS cnt FROM users');
    const isFirstUser = userCountRes.rows[0].cnt === 0;

    const insertRes = await client.query(
      `INSERT INTO users (name, phone, pin_hash, pin_salt, monthly_budget_paise, biometric_enabled)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [name, phone, pinHash, salt, monthlyBudgetPaise, biometricEnabled]
    );
    const newUser = insertRes.rows[0];

    if (isFirstUser) {
      await client.query('UPDATE categories SET user_id = $1 WHERE user_id IS NULL', [newUser.id]);
      await client.query('UPDATE transactions SET user_id = $1 WHERE user_id IS NULL', [newUser.id]);
    }
    await seedDefaultCategoriesForUser(client, newUser.id);
    await client.query('COMMIT');

    const token = signAuthToken(newUser.id);
    res.status(201).json({ token, user: mapUser(newUser) });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') {
      return res.status(409).json({ error: 'An account with this mobile number already exists' });
    }
    console.error('POST /api/auth/register error:', err);
    res.status(500).json({ error: 'Failed to create profile' });
  } finally {
    client.release();
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const phone = normalizePhone(req.body?.phone);
    const pin = String(req.body?.pin ?? '');
    if (!phone || !isValidPin(pin)) {
      return res.status(400).json({ error: 'Valid mobile number and 4–6 digit PIN are required' });
    }

    const { rows } = await pool.query('SELECT * FROM users WHERE phone = $1', [phone]);
    if (rows.length === 0 || !verifyPin(pin, rows[0].pin_salt, rows[0].pin_hash)) {
      return res.status(401).json({ error: 'Invalid mobile number or PIN' });
    }

    const user = rows[0];
    const token = signAuthToken(user.id);
    res.json({ token, user: mapUser(user) });
  } catch (err) {
    console.error('POST /api/auth/login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

app.get('/api/auth/me', requireAuth, async (req, res) => {
  const beforeMonth = req.user.last_salary_month;
  await ensureAutoSalaryForUser(req.user);
  if (req.user.salary_paise && req.user.last_salary_month !== beforeMonth) {
    const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [req.user.id]);
    return res.json({ user: mapUser(rows[0] || req.user) });
  }
  res.json({ user: mapUser(req.user) });
});

app.patch('/api/auth/profile', requireAuth, async (req, res) => {
  try {
    const updates = [];
    const params = [];

    if (req.body.name !== undefined) {
      const name = String(req.body.name).trim();
      if (name.length < 2) {
        return res.status(400).json({ error: 'Name must be at least 2 characters' });
      }
      params.push(name);
      updates.push(`name = $${params.length}`);
    }

    if (req.body.monthlyBudgetPaise !== undefined) {
      const raw = req.body.monthlyBudgetPaise;
      const budget = raw === null || raw === '' ? null : Number(raw);
      if (budget !== null && (!Number.isInteger(budget) || budget <= 0)) {
        return res.status(400).json({ error: 'Monthly budget must be greater than zero' });
      }
      params.push(budget);
      updates.push(`monthly_budget_paise = $${params.length}`);
    }

    if (req.body.salaryPaise !== undefined) {
      const raw = req.body.salaryPaise;
      const sal = raw === null || raw === '' ? null : Number(raw);
      if (sal !== null && (!Number.isInteger(sal) || sal <= 0)) {
        return res.status(400).json({ error: 'Monthly salary must be greater than zero' });
      }
      params.push(sal);
      updates.push(`salary_paise = $${params.length}`);
    }

    if (req.body.salaryDay !== undefined) {
      const raw = req.body.salaryDay;
      const sDay = raw === null || raw === '' ? null : Number(raw);
      if (sDay !== null && (!Number.isInteger(sDay) || sDay < 1 || sDay > 31)) {
        return res.status(400).json({ error: 'Salary date must be between 1 and 31' });
      }
      params.push(sDay);
      updates.push(`salary_day = $${params.length}`);
    }

    if (req.body.biometricEnabled !== undefined) {
      params.push(Boolean(req.body.biometricEnabled));
      updates.push(`biometric_enabled = $${params.length}`);
    }

    if (req.body.phone !== undefined) {
      const nextPhone = normalizePhone(req.body.phone);
      if (!nextPhone) {
        return res.status(400).json({ error: 'Enter a valid 10 to 15 digit mobile number' });
      }
      if (nextPhone !== req.user.phone) {
        const currentPin = String(req.body.currentPin ?? '');
        if (!verifyPin(currentPin, req.user.pin_salt, req.user.pin_hash)) {
          return res.status(401).json({ error: 'Current PIN is required to change mobile number' });
        }
        const existingPhone = await pool.query(
          'SELECT id FROM users WHERE phone = $1 AND id <> $2',
          [nextPhone, req.user.id]
        );
        if (existingPhone.rows.length > 0) {
          return res.status(409).json({ error: 'This mobile number is already registered' });
        }
        params.push(nextPhone);
        updates.push(`phone = $${params.length}`);
      }
    }

    if (req.body.newPin !== undefined) {
      const currentPin = String(req.body.currentPin ?? '');
      const newPin = String(req.body.newPin ?? '');
      if (!verifyPin(currentPin, req.user.pin_salt, req.user.pin_hash)) {
        return res.status(401).json({ error: 'Current PIN is incorrect' });
      }
      if (!isValidPin(newPin)) {
        return res.status(400).json({ error: 'New PIN must be 4 to 6 digits' });
      }
      const newSalt = crypto.randomBytes(16).toString('hex');
      const newHash = hashPin(newPin, newSalt);
      params.push(newHash);
      updates.push(`pin_hash = $${params.length}`);
      params.push(newSalt);
      updates.push(`pin_salt = $${params.length}`);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    updates.push('updated_at = NOW()');
    params.push(req.user.id);
    const { rows } = await pool.query(
      `UPDATE users SET ${updates.join(', ')} WHERE id = $${params.length} RETURNING *`,
      params
    );

    res.json({ user: mapUser(rows[0]) });
  } catch (err) {
    console.error('PATCH /api/auth/profile error:', err);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// Smart Monthly Dashboard + Safe-to-Spend
app.get('/api/dashboard', requireAuth, async (req, res) => {
  try {
    const todayParam = isValidIsoDate(String(req.query.today ?? ''))
      ? String(req.query.today)
      : new Date().toISOString().slice(0, 10);
    await ensureAutoSalaryForUser(req.user, todayParam);
    const month = req.query.month ? String(req.query.month) : todayParam.slice(0, 7);
    if (!isValidMonthKey(month)) {
      return res.status(400).json({ error: 'Invalid month format (expected YYYY-MM)' });
    }

    const prevMonth = getPreviousMonthKey(month);
    const [year, mon] = month.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(year, mon, 0)).getUTCDate();
    const currentMonthKey = todayParam.slice(0, 7);
    const todayDay = Number(todayParam.slice(8, 10));

    let remainingDaysInMonth = 0;
    if (month === currentMonthKey) {
      remainingDaysInMonth = Math.max(1, daysInMonth - todayDay + 1);
    } else if (month > currentMonthKey) {
      remainingDaysInMonth = daysInMonth;
    }

    const [currSummaryRes, prevSummaryRes, dailyRes, recentRes, upcomingEmisRes] = await Promise.all([
      pool.query(
        `SELECT
           COALESCE(SUM(CASE WHEN type = 'income' THEN amount_paise ELSE 0 END), 0)::bigint AS total_income,
           COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_paise ELSE 0 END), 0)::bigint AS total_expense,
           COUNT(*)::int AS count
         FROM transactions
         WHERE user_id = $1 AND TO_CHAR(date, 'YYYY-MM') = $2`,
        [req.user.id, month]
      ),
      pool.query(
        `SELECT
           COALESCE(SUM(CASE WHEN type = 'income' THEN amount_paise ELSE 0 END), 0)::bigint AS total_income,
           COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_paise ELSE 0 END), 0)::bigint AS total_expense,
           COUNT(*)::int AS count
         FROM transactions
         WHERE user_id = $1 AND TO_CHAR(date, 'YYYY-MM') = $2`,
        [req.user.id, prevMonth]
      ),
      pool.query(
        `SELECT EXTRACT(DAY FROM date)::int AS day,
                COALESCE(SUM(amount_paise), 0)::bigint AS expense_paise
         FROM transactions
         WHERE user_id = $1 AND type = 'expense' AND TO_CHAR(date, 'YYYY-MM') = $2
         GROUP BY EXTRACT(DAY FROM date)
         ORDER BY day ASC`,
        [req.user.id, month]
      ),
      pool.query(
        `SELECT t.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color
         FROM transactions t
         JOIN categories c ON c.id = t.category_id
         WHERE t.user_id = $1 AND TO_CHAR(t.date, 'YYYY-MM') = $2
         ORDER BY t.date DESC, t.id DESC
         LIMIT 8`,
        [req.user.id, month]
      ),
      pool.query(
        `SELECT
           COALESCE(SUM(emi_amount_paise), 0)::bigint AS total_due,
           COUNT(*)::int AS cnt
         FROM emis
         WHERE user_id = $1
           AND is_active = TRUE
           AND paid_months < tenure_months
           AND TO_CHAR(start_date, 'YYYY-MM') <= $2
           AND (last_paid_month IS NULL OR last_paid_month <> $2)`,
        [req.user.id, month]
      ),
    ]);

    const currIncome = Number(currSummaryRes.rows[0].total_income);
    const currExpense = Number(currSummaryRes.rows[0].total_expense);
    const remainingBalancePaise = currIncome - currExpense;

    const prevIncome = Number(prevSummaryRes.rows[0].total_income);
    const prevExpense = Number(prevSummaryRes.rows[0].total_expense);
    const prevBalancePaise = prevIncome - prevExpense;

    const monthlyBudgetPaise =
      req.user.monthly_budget_paise !== null && req.user.monthly_budget_paise !== undefined
        ? Number(req.user.monthly_budget_paise)
        : null;
    const safeBasePaise = monthlyBudgetPaise ?? currIncome;
    const safeToSpendMonthPaise = safeBasePaise - currExpense;
    const safeToSpendPerDayPaise =
      remainingDaysInMonth > 0
        ? Math.floor(Math.max(0, safeToSpendMonthPaise) / remainingDaysInMonth)
        : 0;

    const savingsPaise = Math.max(0, remainingBalancePaise);
    const savingsRatePct =
      currIncome > 0 ? Math.round((remainingBalancePaise / currIncome) * 100) : 0;

    const dailyMap = new Map(dailyRes.rows.map((r) => [r.day, Number(r.expense_paise)]));
    const dailySeries = [];
    let cumulative = 0;
    for (let d = 1; d <= daysInMonth; d++) {
      const expensePaise = dailyMap.get(d) ?? 0;
      cumulative += expensePaise;
      dailySeries.push({
        day: d,
        expensePaise,
        cumulativeExpensePaise: cumulative,
      });
    }

    res.json({
      month,
      daysInMonth,
      remainingDaysInMonth,
      monthlyBudgetPaise,
      safeBasePaise,
      safeToSpendMonthPaise,
      safeToSpendPerDayPaise,
      totalIncomePaise: currIncome,
      totalExpensePaise: currExpense,
      remainingBalancePaise,
      savingsPaise,
      savingsRatePct,
      upcomingPaymentsPaise: Number(upcomingEmisRes.rows[0].total_due),
      upcomingPaymentsCount: upcomingEmisRes.rows[0].cnt,
      transactionCount: currSummaryRes.rows[0].count,
      previousMonth: {
        month: prevMonth,
        totalIncomePaise: prevIncome,
        totalExpensePaise: prevExpense,
        remainingBalancePaise: prevBalancePaise,
        savingsPaise: Math.max(0, prevBalancePaise),
      },
      dailySeries,
      recentTransactions: recentRes.rows.map(mapTransaction),
    });
  } catch (err) {
    console.error('GET /api/dashboard error:', err);
    res.status(500).json({ error: 'Failed to load dashboard' });
  }
});

// Categories
app.get('/api/categories', requireAuth, async (req, res) => {
  try {
    const includeArchived = req.query.includeArchived === 'true';
    const type = req.query.type;

    const conditions = ['c.user_id = $1'];
    const params = [req.user.id];

    if (!includeArchived) {
      conditions.push('c.is_archived = FALSE');
    }
    if (type && VALID_TYPES.has(String(type))) {
      params.push(String(type));
      conditions.push(`c.type = $${params.length}`);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const { rows } = await pool.query(
      `SELECT c.*, COUNT(t.id)::int AS transaction_count
       FROM categories c
       LEFT JOIN transactions t ON t.category_id = c.id AND t.user_id = c.user_id
       ${where}
       GROUP BY c.id
       ORDER BY c.is_default DESC, c.name ASC`,
      params
    );

    res.json(rows.map(mapCategory));
  } catch (err) {
    console.error('GET /api/categories error:', err);
    res.status(500).json({ error: 'Failed to load categories' });
  }
});

app.post('/api/categories', requireAuth, async (req, res) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    const type = String(req.body?.type ?? '');
    const icon = String(req.body?.icon ?? 'circle-dot').trim();
    const color = String(req.body?.color ?? '#64748b').trim();

    if (!name || !VALID_TYPES.has(type)) {
      return res.status(400).json({ error: 'Valid name and type (income|expense) are required' });
    }

    const { rows } = await pool.query(
      `INSERT INTO categories (user_id, name, type, icon, color, is_default)
       VALUES ($1, $2, $3, $4, $5, FALSE)
       RETURNING *`,
      [req.user.id, name, type, icon, color]
    );

    res.status(201).json(mapCategory({ ...rows[0], transaction_count: 0 }));
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Category with this name and type already exists' });
    }
    console.error('POST /api/categories error:', err);
    res.status(500).json({ error: 'Failed to create category' });
  }
});

app.patch('/api/categories/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid category id' });

    const updates = [];
    const params = [];

    if (req.body.name !== undefined) {
      const name = String(req.body.name).trim();
      if (!name) return res.status(400).json({ error: 'Name cannot be empty' });
      params.push(name);
      updates.push(`name = $${params.length}`);
    }
    if (req.body.icon !== undefined) {
      params.push(String(req.body.icon).trim());
      updates.push(`icon = $${params.length}`);
    }
    if (req.body.color !== undefined) {
      params.push(String(req.body.color).trim());
      updates.push(`color = $${params.length}`);
    }
    if (req.body.isArchived !== undefined) {
      params.push(Boolean(req.body.isArchived));
      updates.push(`is_archived = $${params.length}`);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    params.push(id, req.user.id);
    const { rows } = await pool.query(
      `UPDATE categories SET ${updates.join(', ')}
       WHERE id = $${params.length - 1} AND user_id = $${params.length}
       RETURNING *`,
      params
    );

    if (rows.length === 0) return res.status(404).json({ error: 'Category not found' });
    res.json(mapCategory(rows[0]));
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Category with this name already exists' });
    }
    console.error('PATCH /api/categories/:id error:', err);
    res.status(500).json({ error: 'Failed to update category' });
  }
});

app.delete('/api/categories/:id', requireAuth, async (req, res) => {
  const client = await pool.connect();
  try {
    const id = Number(req.params.id);
    const hasReassign = req.query.reassignToId !== undefined && req.query.reassignToId !== '';
    const reassignToId = hasReassign ? Number(req.query.reassignToId) : null;
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid category id' });
    }
    if (hasReassign && (!Number.isInteger(reassignToId) || reassignToId <= 0)) {
      return res.status(400).json({ error: 'Invalid target category id' });
    }

    const catRes = await client.query(
      'SELECT id, type FROM categories WHERE id = $1 AND user_id = $2',
      [id, req.user.id]
    );
    if (catRes.rows.length === 0) {
      return res.status(404).json({ error: 'Category not found' });
    }
    const sourceCategory = catRes.rows[0];

    const countRes = await client.query(
      'SELECT COUNT(*)::int AS cnt FROM transactions WHERE category_id = $1 AND user_id = $2',
      [id, req.user.id]
    );
    const txCount = countRes.rows[0].cnt;

    if (txCount > 0 && !reassignToId) {
      return res.status(409).json({
        error: 'CATEGORY_IN_USE',
        transactionCount: txCount,
      });
    }

    if (reassignToId) {
      if (reassignToId === id) {
        return res.status(400).json({ error: 'Cannot reassign to the same category' });
      }
      const targetRes = await client.query(
        'SELECT id, type, is_archived FROM categories WHERE id = $1 AND user_id = $2',
        [reassignToId, req.user.id]
      );
      if (targetRes.rows.length === 0) {
        return res.status(404).json({ error: 'Target category not found' });
      }
      if (targetRes.rows[0].type !== sourceCategory.type) {
        return res.status(400).json({ error: 'Cannot reassign to a category of a different type' });
      }
      if (targetRes.rows[0].is_archived) {
        return res.status(400).json({ error: 'Cannot reassign to an archived category' });
      }
    }

    await client.query('BEGIN');
    if (txCount > 0 && reassignToId) {
      await client.query(
        'UPDATE transactions SET category_id = $1 WHERE category_id = $2 AND user_id = $3',
        [reassignToId, id, req.user.id]
      );
    }

    await client.query('DELETE FROM categories WHERE id = $1 AND user_id = $2', [id, req.user.id]);

    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('DELETE /api/categories/:id error:', err);
    res.status(500).json({ error: 'Failed to delete category' });
  } finally {
    client.release();
  }
});

// Transactions
app.get('/api/transactions', requireAuth, async (req, res) => {
  try {
    const { month, startDate, endDate, type, categoryIds, paymentModes, q, limit } = req.query;

    const conditions = ['t.user_id = $1'];
    const params = [req.user.id];

    if (month !== undefined && month !== '') {
      if (!isValidMonthKey(String(month))) {
        return res.status(400).json({ error: 'Invalid month format (expected YYYY-MM)' });
      }
      params.push(String(month));
      conditions.push(`TO_CHAR(t.date, 'YYYY-MM') = $${params.length}`);
    } else {
      if (startDate !== undefined && startDate !== '') {
        if (!isValidIsoDate(String(startDate))) {
          return res.status(400).json({ error: 'Invalid startDate' });
        }
        params.push(String(startDate));
        conditions.push(`t.date >= $${params.length}::date`);
      }
      if (endDate !== undefined && endDate !== '') {
        if (!isValidIsoDate(String(endDate))) {
          return res.status(400).json({ error: 'Invalid endDate' });
        }
        params.push(String(endDate));
        conditions.push(`t.date <= $${params.length}::date`);
      }
    }

    if (type && VALID_TYPES.has(String(type))) {
      params.push(String(type));
      conditions.push(`t.type = $${params.length}`);
    }

    if (categoryIds) {
      const ids = String(categoryIds)
        .split(',')
        .map(Number)
        .filter((n) => Number.isInteger(n) && n > 0);
      if (ids.length > 0) {
        params.push(ids);
        conditions.push(`t.category_id = ANY($${params.length}::int[])`);
      }
    }

    if (paymentModes) {
      const modes = String(paymentModes)
        .split(',')
        .filter((m) => VALID_MODES.has(m));
      if (modes.length > 0) {
        params.push(modes);
        conditions.push(`t.payment_mode = ANY($${params.length}::text[])`);
      }
    }

    if (q && String(q).trim()) {
      const search = `%${String(q).trim()}%`;
      params.push(search);
      const pIdx = params.length;
      conditions.push(
        `(t.note ILIKE $${pIdx} OR c.name ILIKE $${pIdx} OR (t.amount_paise % 100 = 0 AND (t.amount_paise / 100)::text ILIKE $${pIdx}) OR (t.amount_paise % 100 <> 0 AND TO_CHAR(t.amount_paise / 100.0, 'FM999999999999990.00') ILIKE $${pIdx}))`
      );
    }

    const where = `WHERE ${conditions.join(' AND ')}`;

    const summaryRes = await pool.query(
      `SELECT
         COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount_paise ELSE 0 END), 0)::bigint AS total_income,
         COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount_paise ELSE 0 END), 0)::bigint AS total_expense,
         COUNT(*)::int AS count
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
       ${where}`,
      params
    );

    const summaryRow = summaryRes.rows[0];
    const totalIncomePaise = Number(summaryRow.total_income);
    const totalExpensePaise = Number(summaryRow.total_expense);

    const listParams = [...params];
    let limitClause = '';
    if (limit && Number.isInteger(Number(limit)) && Number(limit) > 0) {
      listParams.push(Number(limit));
      limitClause = `LIMIT $${listParams.length}`;
    }

    const listRes = await pool.query(
      `SELECT t.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
       ${where}
       ORDER BY t.date DESC, t.id DESC
       ${limitClause}`,
      listParams
    );

    res.json({
      transactions: listRes.rows.map(mapTransaction),
      summary: {
        totalIncomePaise,
        totalExpensePaise,
        netBalancePaise: totalIncomePaise - totalExpensePaise,
        count: summaryRow.count,
      },
    });
  } catch (err) {
    console.error('GET /api/transactions error:', err);
    res.status(500).json({ error: 'Failed to load transactions' });
  }
});

app.post('/api/transactions', requireAuth, async (req, res) => {
  const client = await pool.connect();
  try {
    const payload = parseTransactionPayload(req.body);
    if (!payload) {
      return res.status(400).json({ error: 'Invalid transaction payload' });
    }

    const catErr = await validateCategoryForType(req.user.id, payload.categoryId, payload.type);
    if (catErr) return res.status(catErr.status).json({ error: catErr.error });

    const rawGoalId = req.body?.savingsGoalId;
    const savingsGoalId =
      rawGoalId !== undefined && rawGoalId !== null && rawGoalId !== ''
        ? Number(rawGoalId)
        : null;

    await client.query('BEGIN');
    if (savingsGoalId !== null) {
      if (!Number.isInteger(savingsGoalId) || savingsGoalId <= 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Invalid savings fund selected' });
      }
      const goalCheck = await client.query(
        'SELECT id FROM savings_goals WHERE id = $1 AND user_id = $2 FOR UPDATE',
        [savingsGoalId, req.user.id]
      );
      if (goalCheck.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Savings fund not found' });
      }
      await client.query(
        `UPDATE savings_goals
         SET current_amount_paise = current_amount_paise + $1, updated_at = NOW()
         WHERE id = $2 AND user_id = $3`,
        [payload.amountPaise, savingsGoalId, req.user.id]
      );
    }

    const insertRes = await client.query(
      `INSERT INTO transactions (user_id, type, amount_paise, date, category_id, payment_mode, note, savings_goal_id)
       VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8)
       RETURNING id`,
      [
        req.user.id,
        payload.type,
        payload.amountPaise,
        payload.date,
        payload.categoryId,
        payload.paymentMode,
        payload.note,
        savingsGoalId,
      ]
    );
    await client.query('COMMIT');

    res.status(201).json(await fetchTransactionById(req.user.id, insertRes.rows[0].id));
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('POST /api/transactions error:', err);
    res.status(500).json({ error: 'Failed to create transaction' });
  } finally {
    client.release();
  }
});

app.patch('/api/transactions/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid transaction id' });
    }

    const payload = parseTransactionPayload(req.body);
    if (!payload) {
      return res.status(400).json({ error: 'Invalid transaction payload' });
    }

    const catErr = await validateCategoryForType(req.user.id, payload.categoryId, payload.type);
    if (catErr) return res.status(catErr.status).json({ error: catErr.error });

    const updateRes = await pool.query(
      `UPDATE transactions
       SET type = $1, amount_paise = $2, date = $3::date, category_id = $4, payment_mode = $5, note = $6, updated_at = NOW()
       WHERE id = $7 AND user_id = $8
       RETURNING id`,
      [
        payload.type,
        payload.amountPaise,
        payload.date,
        payload.categoryId,
        payload.paymentMode,
        payload.note,
        id,
        req.user.id,
      ]
    );

    if (updateRes.rowCount === 0) return res.status(404).json({ error: 'Transaction not found' });

    res.json(await fetchTransactionById(req.user.id, id));
  } catch (err) {
    console.error('PATCH /api/transactions/:id error:', err);
    res.status(500).json({ error: 'Failed to update transaction' });
  }
});

app.delete('/api/transactions/:id', requireAuth, async (req, res) => {
  const client = await pool.connect();
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid transaction id' });
    }

    await client.query('BEGIN');
    const delRes = await client.query(
      'DELETE FROM transactions WHERE id = $1 AND user_id = $2 RETURNING id, amount_paise, savings_goal_id',
      [id, req.user.id]
    );
    if (delRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Transaction not found' });
    }
    const deleted = delRes.rows[0];
    if (deleted.savings_goal_id) {
      await client.query(
        `UPDATE savings_goals
         SET current_amount_paise = GREATEST(0, current_amount_paise - $1), updated_at = NOW()
         WHERE id = $2 AND user_id = $3`,
        [Number(deleted.amount_paise), deleted.savings_goal_id, req.user.id]
      );
    }
    await client.query('COMMIT');

    res.json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('DELETE /api/transactions/:id error:', err);
    res.status(500).json({ error: 'Failed to delete transaction' });
  } finally {
    client.release();
  }
});

// Savings Goals & Mutual Funds
function mapSavingsGoal(row) {
  const currentAmountPaise = Number(row.current_amount_paise || 0);
  const targetAmountPaise =
    row.target_amount_paise !== null && row.target_amount_paise !== undefined
      ? Number(row.target_amount_paise)
      : null;
  const monthlySipPaise =
    row.monthly_sip_paise !== null && row.monthly_sip_paise !== undefined
      ? Number(row.monthly_sip_paise)
      : null;
  const progressPct =
    targetAmountPaise && targetAmountPaise > 0
      ? Math.min(100, Math.round((currentAmountPaise / targetAmountPaise) * 100))
      : 0;
  const remainingPaise =
    targetAmountPaise && targetAmountPaise > 0
      ? Math.max(0, targetAmountPaise - currentAmountPaise)
      : 0;

  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    currentAmountPaise,
    targetAmountPaise,
    monthlySipPaise,
    targetDate: row.target_date ? row.target_date.toISOString().slice(0, 10) : null,
    note: row.note ?? '',
    progressPct,
    remainingPaise,
    isArchived: Boolean(row.is_archived),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

app.get('/api/savings', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT * FROM savings_goals
       WHERE user_id = $1 AND is_archived = FALSE
       ORDER BY kind ASC, id DESC`,
      [req.user.id]
    );
    res.json(rows.map(mapSavingsGoal));
  } catch (err) {
    console.error('GET /api/savings error:', err);
    res.status(500).json({ error: 'Failed to load savings & funds' });
  }
});

app.post('/api/savings', requireAuth, async (req, res) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    const kind = req.body?.kind === 'mutual_fund' ? 'mutual_fund' : 'goal';
    const currentAmountPaise = Number(req.body?.currentAmountPaise ?? 0);
    const rawTarget = req.body?.targetAmountPaise;
    const targetAmountPaise =
      rawTarget !== undefined && rawTarget !== null && rawTarget !== '' ? Number(rawTarget) : null;
    const rawSip = req.body?.monthlySipPaise;
    const monthlySipPaise =
      rawSip !== undefined && rawSip !== null && rawSip !== '' ? Number(rawSip) : null;
    const targetDate = isValidIsoDate(String(req.body?.targetDate ?? ''))
      ? String(req.body.targetDate)
      : null;
    const note = String(req.body?.note ?? '').trim().slice(0, 160);

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Fund / goal name must be at least 2 characters' });
    }
    if (!Number.isInteger(currentAmountPaise) || currentAmountPaise < 0) {
      return res.status(400).json({ error: 'Current amount must be ₹0 or greater' });
    }
    if (targetAmountPaise !== null && (!Number.isInteger(targetAmountPaise) || targetAmountPaise <= 0)) {
      return res.status(400).json({ error: 'Target amount must be greater than ₹0' });
    }
    if (monthlySipPaise !== null && (!Number.isInteger(monthlySipPaise) || monthlySipPaise <= 0)) {
      return res.status(400).json({ error: 'Monthly SIP amount must be greater than ₹0' });
    }

    const { rows } = await pool.query(
      `INSERT INTO savings_goals (
         user_id, name, kind, current_amount_paise, target_amount_paise, monthly_sip_paise, target_date, note
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8)
       RETURNING *`,
      [req.user.id, name, kind, currentAmountPaise, targetAmountPaise, monthlySipPaise, targetDate, note]
    );
    res.status(201).json(mapSavingsGoal(rows[0]));
  } catch (err) {
    console.error('POST /api/savings error:', err);
    res.status(500).json({ error: 'Failed to create savings goal' });
  }
});

app.patch('/api/savings/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid savings id' });
    }

    if (req.body?.action === 'contribute') {
      const addPaise = Number(req.body?.amountPaise ?? 0);
      if (!Number.isInteger(addPaise) || addPaise <= 0) {
        return res.status(400).json({ error: 'Contribution amount must be greater than ₹0' });
      }
      const deductFromBalance = req.body?.deductFromBalance !== false;
      const paymentMode = VALID_MODES.has(String(req.body?.paymentMode ?? ''))
        ? String(req.body.paymentMode)
        : 'upi';
      const dateStr = isValidIsoDate(String(req.body?.date ?? ''))
        ? String(req.body.date)
        : new Date().toISOString().slice(0, 10);

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const { rows } = await client.query(
          `UPDATE savings_goals
           SET current_amount_paise = current_amount_paise + $1, updated_at = NOW()
           WHERE id = $2 AND user_id = $3
           RETURNING *`,
          [addPaise, id, req.user.id]
        );
        if (rows.length === 0) {
          await client.query('ROLLBACK');
          return res.status(404).json({ error: 'Savings fund not found' });
        }
        const goal = rows[0];

        if (deductFromBalance) {
          let catId = null;
          const catRes = await client.query(
            `SELECT id FROM categories
             WHERE user_id = $1 AND type = 'expense' AND LOWER(name) IN ('savings', 'investment')
             ORDER BY id ASC LIMIT 1`,
            [req.user.id]
          );
          if (catRes.rows.length > 0) {
            catId = catRes.rows[0].id;
          } else {
            const insCat = await client.query(
              `INSERT INTO categories (user_id, name, type, icon, color, is_default)
               VALUES ($1, 'Savings', 'expense', 'trending-up', '#10b981', FALSE)
               RETURNING id`,
              [req.user.id]
            );
            catId = insCat.rows[0].id;
          }

          const txNote =
            goal.kind === 'mutual_fund'
              ? `Mutual Fund SIP: ${goal.name}`
              : `Savings: ${goal.name}`;
          await client.query(
            `INSERT INTO transactions (user_id, type, amount_paise, date, category_id, payment_mode, note, savings_goal_id)
             VALUES ($1, 'expense', $2, $3::date, $4, $5, $6, $7)`,
            [req.user.id, addPaise, dateStr, catId, paymentMode, txNote, id]
          );
        }

        await client.query('COMMIT');
        return res.json(mapSavingsGoal(goal));
      } catch (txErr) {
        await client.query('ROLLBACK').catch(() => {});
        throw txErr;
      } finally {
        client.release();
      }
    }

    const name = String(req.body?.name ?? '').trim();
    const kind = req.body?.kind === 'mutual_fund' ? 'mutual_fund' : 'goal';
    const currentAmountPaise = Number(req.body?.currentAmountPaise ?? 0);
    const rawTarget = req.body?.targetAmountPaise;
    const targetAmountPaise =
      rawTarget !== undefined && rawTarget !== null && rawTarget !== '' ? Number(rawTarget) : null;
    const rawSip = req.body?.monthlySipPaise;
    const monthlySipPaise =
      rawSip !== undefined && rawSip !== null && rawSip !== '' ? Number(rawSip) : null;
    const targetDate = isValidIsoDate(String(req.body?.targetDate ?? ''))
      ? String(req.body.targetDate)
      : null;
    const note = String(req.body?.note ?? '').trim().slice(0, 160);

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Fund / goal name must be at least 2 characters' });
    }
    if (!Number.isInteger(currentAmountPaise) || currentAmountPaise < 0) {
      return res.status(400).json({ error: 'Current amount must be ₹0 or greater' });
    }

    const { rows } = await pool.query(
      `UPDATE savings_goals
       SET name = $1, kind = $2, current_amount_paise = $3, target_amount_paise = $4,
           monthly_sip_paise = $5, target_date = $6::date, note = $7, updated_at = NOW()
       WHERE id = $8 AND user_id = $9
       RETURNING *`,
      [name, kind, currentAmountPaise, targetAmountPaise, monthlySipPaise, targetDate, note, id, req.user.id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Savings fund not found' });
    res.json(mapSavingsGoal(rows[0]));
  } catch (err) {
    console.error('PATCH /api/savings/:id error:', err);
    res.status(500).json({ error: 'Failed to update savings fund' });
  }
});

app.delete('/api/savings/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid savings id' });
    }
    const delRes = await pool.query(
      'DELETE FROM savings_goals WHERE id = $1 AND user_id = $2 RETURNING id',
      [id, req.user.id]
    );
    if (delRes.rowCount === 0) return res.status(404).json({ error: 'Savings fund not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/savings/:id error:', err);
    res.status(500).json({ error: 'Failed to delete savings fund' });
  }
});

// Category Budgets (Phase 2)
app.get('/api/budgets', requireAuth, async (req, res) => {
  try {
    const month = req.query.month ? String(req.query.month) : new Date().toISOString().slice(0, 7);
    if (!isValidMonthKey(month)) {
      return res.status(400).json({ error: 'Invalid month format (expected YYYY-MM)' });
    }
    const [y, m] = month.split('-').map(Number);
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const startDate = `${month}-01`;
    const endDate = `${month}-${String(days).padStart(2, '0')}`;

    const { rows } = await pool.query(
      `SELECT
         c.id AS category_id,
         c.name AS category_name,
         c.icon AS category_icon,
         c.color AS category_color,
         b.id AS budget_id,
         b.limit_paise,
         COALESCE(SUM(t.amount_paise), 0)::bigint AS spent_paise
       FROM categories c
       LEFT JOIN category_budgets b
         ON b.category_id = c.id AND b.user_id = c.user_id AND b.month = $2
       LEFT JOIN transactions t
         ON t.category_id = c.id AND t.user_id = c.user_id AND t.type = 'expense'
        AND t.date >= $3::date AND t.date <= $4::date
       WHERE c.user_id = $1 AND c.type = 'expense' AND c.is_archived = FALSE
       GROUP BY c.id, c.name, c.icon, c.color, b.id, b.limit_paise
       ORDER BY (b.limit_paise IS NULL) ASC, spent_paise DESC, c.name ASC`,
      [req.user.id, month, startDate, endDate]
    );

    const budgets = rows.map((r) => {
      const limitPaise = r.limit_paise !== null && r.limit_paise !== undefined ? Number(r.limit_paise) : null;
      const spentPaise = Number(r.spent_paise || 0);
      const pct = limitPaise && limitPaise > 0 ? Math.round((spentPaise / limitPaise) * 100) : 0;
      const status = !limitPaise ? 'unset' : pct >= 100 ? 'over' : pct >= 80 ? 'warning' : 'ok';
      return {
        budgetId: r.budget_id ?? null,
        categoryId: r.category_id,
        categoryName: r.category_name,
        categoryIcon: r.category_icon,
        categoryColor: r.category_color,
        month,
        limitPaise,
        spentPaise,
        pct,
        status,
      };
    });

    res.json({ month, budgets });
  } catch (err) {
    console.error('GET /api/budgets error:', err);
    res.status(500).json({ error: 'Failed to load category budgets' });
  }
});

app.put('/api/budgets', requireAuth, async (req, res) => {
  try {
    const categoryId = Number(req.body?.categoryId);
    const month = String(req.body?.month ?? new Date().toISOString().slice(0, 7));
    const limitPaise = Number(req.body?.limitPaise);

    if (!Number.isInteger(categoryId) || categoryId <= 0) {
      return res.status(400).json({ error: 'Invalid categoryId' });
    }
    if (!isValidMonthKey(month)) {
      return res.status(400).json({ error: 'Invalid month format' });
    }
    if (!Number.isInteger(limitPaise) || limitPaise <= 0) {
      return res.status(400).json({ error: 'Budget limit must be greater than ₹0' });
    }

    const catErr = await validateCategoryForType(req.user.id, categoryId, 'expense');
    if (catErr) return res.status(catErr.status).json({ error: catErr.error });

    const { rows } = await pool.query(
      `INSERT INTO category_budgets (user_id, category_id, month, limit_paise)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, category_id, month)
       DO UPDATE SET limit_paise = EXCLUDED.limit_paise, updated_at = NOW()
       RETURNING id, category_id, month, limit_paise`,
      [req.user.id, categoryId, month, limitPaise]
    );
    res.json({
      budgetId: rows[0].id,
      categoryId: rows[0].category_id,
      month: rows[0].month,
      limitPaise: Number(rows[0].limit_paise),
    });
  } catch (err) {
    console.error('PUT /api/budgets error:', err);
    res.status(500).json({ error: 'Failed to save category budget' });
  }
});

app.post('/api/budgets/copy-previous', requireAuth, async (req, res) => {
  try {
    const month = String(req.body?.month ?? new Date().toISOString().slice(0, 7));
    if (!isValidMonthKey(month)) {
      return res.status(400).json({ error: 'Invalid month format' });
    }
    const prevMonth = getPreviousMonthKey(month);

    const result = await pool.query(
      `INSERT INTO category_budgets (user_id, category_id, month, limit_paise)
       SELECT user_id, category_id, $3, limit_paise
       FROM category_budgets
       WHERE user_id = $1 AND month = $2
       ON CONFLICT (user_id, category_id, month) DO NOTHING`,
      [req.user.id, prevMonth, month]
    );
    res.json({ ok: true, copiedCount: result.rowCount || 0 });
  } catch (err) {
    console.error('POST /api/budgets/copy-previous error:', err);
    res.status(500).json({ error: 'Failed to copy previous month budgets' });
  }
});

app.delete('/api/budgets/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid budget id' });
    }
    await pool.query('DELETE FROM category_budgets WHERE id = $1 AND user_id = $2', [id, req.user.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/budgets/:id error:', err);
    res.status(500).json({ error: 'Failed to remove category budget' });
  }
});

// Friends Lent & Borrowed (IOUs + Reminders)
function addDaysIso(isoDate, days) {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function nextSalaryDateOnOrAfter(isoDate, salaryDay) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const daysInThisMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const clampedThis = Math.min(salaryDay, daysInThisMonth);
  if (d < clampedThis) {
    return `${y}-${String(m).padStart(2, '0')}-${String(clampedThis).padStart(2, '0')}`;
  }
  const nextM = m === 12 ? 1 : m + 1;
  const nextY = m === 12 ? y + 1 : y;
  const daysInNext = new Date(Date.UTC(nextY, nextM, 0)).getUTCDate();
  const clampedNext = Math.min(salaryDay, daysInNext);
  return `${nextY}-${String(nextM).padStart(2, '0')}-${String(clampedNext).padStart(2, '0')}`;
}

function mapFriendIou(row) {
  return {
    id: row.id,
    direction: row.direction,
    friendName: row.friend_name,
    amountPaise: Number(row.amount_paise),
    txDate: row.tx_date.toISOString().slice(0, 10),
    remindAfterDays: row.remind_after_days !== null ? Number(row.remind_after_days) : null,
    remindOnSalary: Boolean(row.remind_on_salary),
    remindDate: row.remind_date ? row.remind_date.toISOString().slice(0, 10) : null,
    paymentMode: row.payment_mode,
    note: row.note ?? '',
    isSettled: Boolean(row.is_settled),
    settledAt: row.settled_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

app.get('/api/friends', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT * FROM friend_ious
       WHERE user_id = $1
       ORDER BY is_settled ASC, remind_date ASC NULLS LAST, id DESC`,
      [req.user.id]
    );
    res.json({ items: rows.map(mapFriendIou) });
  } catch (err) {
    console.error('GET /api/friends error:', err);
    res.status(500).json({ error: 'Failed to load friend entries' });
  }
});

app.post('/api/friends', requireAuth, async (req, res) => {
  const client = await pool.connect();
  try {
    const direction = req.body?.direction === 'borrowed' ? 'borrowed' : 'lent';
    const friendName = String(req.body?.friendName ?? '').trim();
    const amountPaise = Number(req.body?.amountPaise ?? 0);
    const txDate = isValidIsoDate(String(req.body?.txDate ?? ''))
      ? String(req.body.txDate)
      : new Date().toISOString().slice(0, 10);
    const paymentMode = VALID_MODES.has(String(req.body?.paymentMode ?? ''))
      ? String(req.body.paymentMode)
      : 'upi';
    const note = String(req.body?.note ?? '').trim().slice(0, 160);
    const logTransaction = Boolean(req.body?.logTransaction);

    const rawDays = req.body?.remindAfterDays;
    const remindAfterDays =
      rawDays !== undefined && rawDays !== null && rawDays !== '' ? Number(rawDays) : null;
    const remindOnSalary = Boolean(req.body?.remindOnSalary);
    let remindDate = isValidIsoDate(String(req.body?.remindDate ?? ''))
      ? String(req.body.remindDate)
      : null;

    if (!friendName || friendName.length < 2) {
      return res.status(400).json({ error: 'Friend name must be at least 2 characters' });
    }
    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      return res.status(400).json({ error: 'Amount must be greater than ₹0' });
    }
    if (remindAfterDays !== null && (!Number.isInteger(remindAfterDays) || remindAfterDays < 1 || remindAfterDays > 365)) {
      return res.status(400).json({ error: 'Reminder days must be between 1 and 365' });
    }

    if (!remindDate) {
      if (direction === 'lent' && remindAfterDays) {
        remindDate = addDaysIso(txDate, remindAfterDays);
      } else if (direction === 'borrowed' && remindOnSalary && req.user.salary_day) {
        remindDate = nextSalaryDateOnOrAfter(txDate, Number(req.user.salary_day));
      }
    }

    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO friend_ious (
         user_id, direction, friend_name, amount_paise, tx_date,
         remind_after_days, remind_on_salary, remind_date, payment_mode, note
       )
       VALUES ($1, $2, $3, $4, $5::date, $6, $7, $8::date, $9, $10)
       RETURNING *`,
      [
        req.user.id,
        direction,
        friendName,
        amountPaise,
        txDate,
        remindAfterDays,
        remindOnSalary,
        remindDate,
        paymentMode,
        note,
      ]
    );

    if (logTransaction) {
      const txType = direction === 'lent' ? 'expense' : 'income';
      const catRes = await client.query(
        `SELECT id FROM categories
         WHERE user_id = $1 AND type = $2 AND is_archived = FALSE
         ORDER BY (LOWER(name) = 'other') DESC, id ASC
         LIMIT 1`,
        [req.user.id, txType]
      );
      if (catRes.rows.length > 0) {
        const txNote =
          direction === 'lent'
            ? `Lent to ${friendName}${note ? `: ${note}` : ''}`
            : `Borrowed from ${friendName}${note ? `: ${note}` : ''}`;
        await client.query(
          `INSERT INTO transactions (user_id, type, amount_paise, date, category_id, payment_mode, note)
           VALUES ($1, $2, $3, $4::date, $5, $6, $7)`,
          [req.user.id, txType, amountPaise, txDate, catRes.rows[0].id, paymentMode, txNote.slice(0, 120)]
        );
      }
    }

    await client.query('COMMIT');
    res.status(201).json(mapFriendIou(rows[0]));
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('POST /api/friends error:', err);
    res.status(500).json({ error: 'Failed to create friend entry' });
  } finally {
    client.release();
  }
});

app.patch('/api/friends/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid friend entry id' });
    }

    if (req.body?.action === 'settle' || req.body?.action === 'unsettle') {
      const settle = req.body.action === 'settle';
      const { rows } = await pool.query(
        `UPDATE friend_ious
         SET is_settled = $1, settled_at = $2, updated_at = NOW()
         WHERE id = $3 AND user_id = $4
         RETURNING *`,
        [settle, settle ? new Date().toISOString() : null, id, req.user.id]
      );
      if (rows.length === 0) return res.status(404).json({ error: 'Entry not found' });
      return res.json(mapFriendIou(rows[0]));
    }

    return res.status(400).json({ error: 'Unsupported action' });
  } catch (err) {
    console.error('PATCH /api/friends/:id error:', err);
    res.status(500).json({ error: 'Failed to update friend entry' });
  }
});

app.delete('/api/friends/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid friend entry id' });
    }
    const delRes = await pool.query(
      'DELETE FROM friend_ious WHERE id = $1 AND user_id = $2 RETURNING id',
      [id, req.user.id]
    );
    if (delRes.rowCount === 0) return res.status(404).json({ error: 'Entry not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/friends/:id error:', err);
    res.status(500).json({ error: 'Failed to delete friend entry' });
  }
});

// Cash & Wallets Management (Account, Purse & Transfers)
async function ensureDefaultWalletsForUser(userId) {
  const countRes = await pool.query('SELECT COUNT(*)::int AS cnt FROM wallets WHERE user_id = $1', [userId]);
  if (countRes.rows[0].cnt > 0) return;

  await pool.query(
    `INSERT INTO wallets (user_id, name, kind, balance_paise, is_default)
     VALUES
       ($1, 'Bank Account', 'bank', 0, TRUE),
       ($1, 'Purse (Cash)', 'cash', 0, TRUE)
     ON CONFLICT (user_id, LOWER(name)) DO NOTHING`,
    [userId]
  );
}

function mapWallet(row) {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    balancePaise: Number(row.balance_paise || 0),
    isDefault: Boolean(row.is_default),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

app.get('/api/wallets', requireAuth, async (req, res) => {
  try {
    await ensureDefaultWalletsForUser(req.user.id);
    const [walletsRes, transfersRes] = await Promise.all([
      pool.query(
        `SELECT * FROM wallets
         WHERE user_id = $1
         ORDER BY is_default DESC, id ASC`,
        [req.user.id]
      ),
      pool.query(
        `SELECT wt.*, fw.name AS from_wallet_name, tw.name AS to_wallet_name
         FROM wallet_transfers wt
         LEFT JOIN wallets fw ON fw.id = wt.from_wallet_id
         LEFT JOIN wallets tw ON tw.id = wt.to_wallet_id
         WHERE wt.user_id = $1
         ORDER BY wt.id DESC
         LIMIT 25`,
        [req.user.id]
      ),
    ]);

    res.json({
      wallets: walletsRes.rows.map(mapWallet),
      transfers: transfersRes.rows.map((r) => ({
        id: r.id,
        fromWalletId: r.from_wallet_id,
        fromWalletName: r.from_wallet_name ?? null,
        toWalletId: r.to_wallet_id,
        toWalletName: r.to_wallet_name ?? null,
        amountPaise: Number(r.amount_paise),
        action: r.action,
        txDate: r.tx_date.toISOString().slice(0, 10),
        note: r.note ?? '',
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    console.error('GET /api/wallets error:', err);
    res.status(500).json({ error: 'Failed to load wallets' });
  }
});

app.post('/api/wallets', requireAuth, async (req, res) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    const kind = ['bank', 'cash', 'card', 'other'].includes(req.body?.kind)
      ? req.body.kind
      : 'other';
    const balancePaise = Number(req.body?.balancePaise ?? 0);

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Wallet name must be at least 2 characters' });
    }
    if (!Number.isInteger(balancePaise) || balancePaise < 0) {
      return res.status(400).json({ error: 'Balance must be ₹0 or greater' });
    }

    const { rows } = await pool.query(
      `INSERT INTO wallets (user_id, name, kind, balance_paise, is_default)
       VALUES ($1, $2, $3, $4, FALSE)
       RETURNING *`,
      [req.user.id, name.slice(0, 40), kind, balancePaise]
    );
    res.status(201).json(mapWallet(rows[0]));
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'A wallet with this name already exists' });
    }
    console.error('POST /api/wallets error:', err);
    res.status(500).json({ error: 'Failed to create wallet' });
  }
});

app.patch('/api/wallets/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid wallet id' });
    }

    const updates = [];
    const params = [];
    if (req.body?.name !== undefined) {
      const name = String(req.body.name).trim();
      if (name.length < 2) return res.status(400).json({ error: 'Wallet name must be at least 2 characters' });
      params.push(name.slice(0, 40));
      updates.push(`name = $${params.length}`);
    }
    if (req.body?.balancePaise !== undefined) {
      const balancePaise = Number(req.body.balancePaise);
      if (!Number.isInteger(balancePaise) || balancePaise < 0) {
        return res.status(400).json({ error: 'Balance must be ₹0 or greater' });
      }
      params.push(balancePaise);
      updates.push(`balance_paise = $${params.length}`);
    }
    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    updates.push('updated_at = NOW()');
    params.push(id, req.user.id);
    const { rows } = await pool.query(
      `UPDATE wallets SET ${updates.join(', ')}
       WHERE id = $${params.length - 1} AND user_id = $${params.length}
       RETURNING *`,
      params
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Wallet not found' });
    res.json(mapWallet(rows[0]));
  } catch (err) {
    console.error('PATCH /api/wallets/:id error:', err);
    res.status(500).json({ error: 'Failed to update wallet' });
  }
});

app.post('/api/wallets/move', requireAuth, async (req, res) => {
  const client = await pool.connect();
  try {
    const action = ['withdraw', 'deposit', 'transfer', 'adjust'].includes(req.body?.action)
      ? req.body.action
      : 'transfer';
    const fromWalletId = req.body?.fromWalletId ? Number(req.body.fromWalletId) : null;
    const toWalletId = req.body?.toWalletId ? Number(req.body.toWalletId) : null;
    const amountPaise = Number(req.body?.amountPaise ?? 0);
    const txDate = isValidIsoDate(String(req.body?.txDate ?? ''))
      ? String(req.body.txDate)
      : new Date().toISOString().slice(0, 10);
    const note = String(req.body?.note ?? '').trim().slice(0, 120);

    if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
      return res.status(400).json({ error: 'Amount must be greater than ₹0' });
    }
    if (!fromWalletId && !toWalletId) {
      return res.status(400).json({ error: 'Select a source or destination wallet' });
    }
    if (fromWalletId && toWalletId && fromWalletId === toWalletId) {
      return res.status(400).json({ error: 'Source and destination wallets must be different' });
    }

    await client.query('BEGIN');

    if (fromWalletId) {
      const fromRes = await client.query(
        'SELECT id, balance_paise FROM wallets WHERE id = $1 AND user_id = $2 FOR UPDATE',
        [fromWalletId, req.user.id]
      );
      if (fromRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Source wallet not found' });
      }
      const nextFrom = Math.max(0, Number(fromRes.rows[0].balance_paise) - amountPaise);
      await client.query(
        'UPDATE wallets SET balance_paise = $1, updated_at = NOW() WHERE id = $2',
        [nextFrom, fromWalletId]
      );
    }

    if (toWalletId) {
      const toRes = await client.query(
        'SELECT id, balance_paise FROM wallets WHERE id = $1 AND user_id = $2 FOR UPDATE',
        [toWalletId, req.user.id]
      );
      if (toRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'Destination wallet not found' });
      }
      const nextTo = Number(toRes.rows[0].balance_paise) + amountPaise;
      await client.query(
        'UPDATE wallets SET balance_paise = $1, updated_at = NOW() WHERE id = $2',
        [nextTo, toWalletId]
      );
    }

    await client.query(
      `INSERT INTO wallet_transfers (user_id, from_wallet_id, to_wallet_id, amount_paise, action, tx_date, note)
       VALUES ($1, $2, $3, $4, $5, $6::date, $7)`,
      [req.user.id, fromWalletId, toWalletId, amountPaise, action, txDate, note]
    );

    await client.query('COMMIT');
    res.status(201).json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('POST /api/wallets/move error:', err);
    res.status(500).json({ error: 'Failed to move funds' });
  } finally {
    client.release();
  }
});

app.delete('/api/wallets/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid wallet id' });
    }
    const delRes = await pool.query(
      'DELETE FROM wallets WHERE id = $1 AND user_id = $2 AND is_default = FALSE RETURNING id',
      [id, req.user.id]
    );
    if (delRes.rowCount === 0) {
      return res.status(400).json({ error: 'Cannot delete default wallet or wallet not found' });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/wallets/:id error:', err);
    res.status(500).json({ error: 'Failed to delete wallet' });
  }
});

// Financial Reports (Monthly, Quarterly, Yearly)
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function getReportWindow(period, year, month, quarter) {
  const pad = (n) => String(n).padStart(2, '0');
  const lastDayOfMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

  if (period === 'monthly') {
    const startDate = `${year}-${pad(month)}-01`;
    const days = lastDayOfMonth(year, month);
    const endDate = `${year}-${pad(month)}-${pad(days)}`;
    const prevY = month === 1 ? year - 1 : year;
    const prevM = month === 1 ? 12 : month - 1;
    const prevStartDate = `${prevY}-${pad(prevM)}-01`;
    const prevEndDate = `${prevY}-${pad(prevM)}-${pad(lastDayOfMonth(prevY, prevM))}`;
    return {
      startDate,
      endDate,
      prevStartDate,
      prevEndDate,
      daysInPeriod: days,
      periodLabel: `${SHORT_MONTHS[month - 1]} ${year}`,
      prevLabel: `${SHORT_MONTHS[prevM - 1]} ${prevY}`,
    };
  }

  if (period === 'quarterly') {
    const startM = (quarter - 1) * 3 + 1;
    const endM = startM + 2;
    const startDate = `${year}-${pad(startM)}-01`;
    const endDate = `${year}-${pad(endM)}-${pad(lastDayOfMonth(year, endM))}`;
    const daysInPeriod =
      lastDayOfMonth(year, startM) + lastDayOfMonth(year, startM + 1) + lastDayOfMonth(year, endM);

    const prevQ = quarter === 1 ? 4 : quarter - 1;
    const prevY = quarter === 1 ? year - 1 : year;
    const prevStartM = (prevQ - 1) * 3 + 1;
    const prevEndM = prevStartM + 2;
    const prevStartDate = `${prevY}-${pad(prevStartM)}-01`;
    const prevEndDate = `${prevY}-${pad(prevEndM)}-${pad(lastDayOfMonth(prevY, prevEndM))}`;
    return {
      startDate,
      endDate,
      prevStartDate,
      prevEndDate,
      daysInPeriod,
      startMonth: startM,
      periodLabel: `Q${quarter} ${year}`,
      prevLabel: `Q${prevQ} ${prevY}`,
    };
  }

  const startDate = `${year}-01-01`;
  const endDate = `${year}-12-31`;
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return {
    startDate,
    endDate,
    prevStartDate: `${year - 1}-01-01`,
    prevEndDate: `${year - 1}-12-31`,
    daysInPeriod: isLeap ? 366 : 365,
    periodLabel: String(year),
    prevLabel: String(year - 1),
  };
}

app.get('/api/reports', requireAuth, async (req, res) => {
  try {
    const period = String(req.query.period ?? 'monthly');
    if (!['monthly', 'quarterly', 'yearly'].includes(period)) {
      return res.status(400).json({ error: 'period must be monthly, quarterly, or yearly' });
    }

    const now = new Date();
    const year = req.query.year ? Number(req.query.year) : now.getUTCFullYear();
    const month = req.query.month ? Number(req.query.month) : now.getUTCMonth() + 1;
    const quarter = req.query.quarter ? Number(req.query.quarter) : Math.ceil((now.getUTCMonth() + 1) / 3);

    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return res.status(400).json({ error: 'Invalid year' });
    }
    if (period === 'monthly' && (!Number.isInteger(month) || month < 1 || month > 12)) {
      return res.status(400).json({ error: 'Month must be between 1 and 12' });
    }
    if (period === 'quarterly' && (!Number.isInteger(quarter) || quarter < 1 || quarter > 4)) {
      return res.status(400).json({ error: 'Quarter must be between 1 and 4' });
    }

    const win = getReportWindow(period, year, month, quarter);

    const [currRes, prevRes, catRes, subRes] = await Promise.all([
      pool.query(
        `SELECT
           COALESCE(SUM(CASE WHEN type = 'income' THEN amount_paise ELSE 0 END), 0)::bigint AS total_income,
           COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_paise ELSE 0 END), 0)::bigint AS total_expense,
           COUNT(*)::int AS count
         FROM transactions
         WHERE user_id = $1 AND date >= $2::date AND date <= $3::date`,
        [req.user.id, win.startDate, win.endDate]
      ),
      pool.query(
        `SELECT
           COALESCE(SUM(CASE WHEN type = 'income' THEN amount_paise ELSE 0 END), 0)::bigint AS total_income,
           COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_paise ELSE 0 END), 0)::bigint AS total_expense
         FROM transactions
         WHERE user_id = $1 AND date >= $2::date AND date <= $3::date`,
        [req.user.id, win.prevStartDate, win.prevEndDate]
      ),
      pool.query(
        `SELECT
           c.id AS category_id,
           c.name AS category_name,
           c.icon AS category_icon,
           c.color AS category_color,
           t.type,
           COALESCE(SUM(t.amount_paise), 0)::bigint AS total_paise,
           COUNT(t.id)::int AS count
         FROM transactions t
         JOIN categories c ON c.id = t.category_id
         WHERE t.user_id = $1 AND t.date >= $2::date AND t.date <= $3::date
         GROUP BY c.id, c.name, c.icon, c.color, t.type
         ORDER BY total_paise DESC`,
        [req.user.id, win.startDate, win.endDate]
      ),
      period === 'monthly'
        ? pool.query(
            `SELECT
               LEAST(5, FLOOR((EXTRACT(DAY FROM date) - 1) / 7)::int + 1) AS bucket,
               COALESCE(SUM(CASE WHEN type = 'income' THEN amount_paise ELSE 0 END), 0)::bigint AS income_paise,
               COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_paise ELSE 0 END), 0)::bigint AS expense_paise
             FROM transactions
             WHERE user_id = $1 AND date >= $2::date AND date <= $3::date
             GROUP BY bucket
             ORDER BY bucket ASC`,
            [req.user.id, win.startDate, win.endDate]
          )
        : pool.query(
            `SELECT
               EXTRACT(MONTH FROM date)::int AS bucket,
               COALESCE(SUM(CASE WHEN type = 'income' THEN amount_paise ELSE 0 END), 0)::bigint AS income_paise,
               COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_paise ELSE 0 END), 0)::bigint AS expense_paise
             FROM transactions
             WHERE user_id = $1 AND date >= $2::date AND date <= $3::date
             GROUP BY bucket
             ORDER BY bucket ASC`,
            [req.user.id, win.startDate, win.endDate]
          ),
    ]);

    const totalIncomePaise = Number(currRes.rows[0].total_income);
    const totalExpensePaise = Number(currRes.rows[0].total_expense);
    const netSavingsPaise = totalIncomePaise - totalExpensePaise;
    const savingsRatePct =
      totalIncomePaise > 0 ? Math.round((netSavingsPaise / totalIncomePaise) * 100) : 0;

    const prevIncomePaise = Number(prevRes.rows[0].total_income);
    const prevExpensePaise = Number(prevRes.rows[0].total_expense);

    const categoryBreakdown = catRes.rows.map((r) => {
      const totalPaise = Number(r.total_paise);
      const denom = r.type === 'income' ? totalIncomePaise : totalExpensePaise;
      return {
        categoryId: r.category_id,
        categoryName: r.category_name,
        categoryIcon: r.category_icon,
        categoryColor: r.category_color,
        type: r.type,
        totalPaise,
        count: r.count,
        sharePct: denom > 0 ? Math.round((totalPaise / denom) * 100) : 0,
      };
    });

    const subMap = new Map(
      subRes.rows.map((r) => [
        Number(r.bucket),
        { incomePaise: Number(r.income_paise), expensePaise: Number(r.expense_paise) },
      ])
    );

    const subPeriods = [];
    if (period === 'monthly') {
      for (let w = 1; w <= 5; w++) {
        const vals = subMap.get(w) ?? { incomePaise: 0, expensePaise: 0 };
        subPeriods.push({ label: `W${w}`, ...vals });
      }
    } else if (period === 'quarterly') {
      for (let m = win.startMonth; m < win.startMonth + 3; m++) {
        const vals = subMap.get(m) ?? { incomePaise: 0, expensePaise: 0 };
        subPeriods.push({ label: SHORT_MONTHS[m - 1], ...vals });
      }
    } else {
      for (let m = 1; m <= 12; m++) {
        const vals = subMap.get(m) ?? { incomePaise: 0, expensePaise: 0 };
        subPeriods.push({ label: SHORT_MONTHS[m - 1], ...vals });
      }
    }

    // Last 6 months trend for Spending Analytics
    const trendEndDate = win.endDate;
    const endDt = new Date(`${win.endDate}T00:00:00Z`);
    const trendStartDt = new Date(Date.UTC(endDt.getUTCFullYear(), endDt.getUTCMonth() - 5, 1));
    const trendStartDate = `${trendStartDt.getUTCFullYear()}-${String(trendStartDt.getUTCMonth() + 1).padStart(2, '0')}-01`;

    const trendRes = await pool.query(
      `SELECT
         TO_CHAR(date, 'YYYY-MM') AS month_key,
         COALESCE(SUM(CASE WHEN type = 'income' THEN amount_paise ELSE 0 END), 0)::bigint AS income_paise,
         COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_paise ELSE 0 END), 0)::bigint AS expense_paise
       FROM transactions
       WHERE user_id = $1 AND date >= $2::date AND date <= $3::date
       GROUP BY TO_CHAR(date, 'YYYY-MM')
       ORDER BY month_key ASC`,
      [req.user.id, trendStartDate, trendEndDate]
    );
    const trendMap = new Map(
      trendRes.rows.map((r) => [
        r.month_key,
        { incomePaise: Number(r.income_paise), expensePaise: Number(r.expense_paise) },
      ])
    );
    const monthlyTrend = [];
    for (let i = 0; i < 6; i++) {
      const d = new Date(Date.UTC(trendStartDt.getUTCFullYear(), trendStartDt.getUTCMonth() + i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const vals = trendMap.get(key) ?? { incomePaise: 0, expensePaise: 0 };
      monthlyTrend.push({
        month: key,
        label: SHORT_MONTHS[d.getUTCMonth()],
        ...vals,
      });
    }

    res.json({
      period,
      year,
      month: period === 'monthly' ? month : undefined,
      quarter: period === 'quarterly' ? quarter : undefined,
      periodLabel: win.periodLabel,
      prevLabel: win.prevLabel,
      startDate: win.startDate,
      endDate: win.endDate,
      daysInPeriod: win.daysInPeriod,
      totalIncomePaise,
      totalExpensePaise,
      netSavingsPaise,
      savingsRatePct,
      averageDailyExpensePaise: Math.round(totalExpensePaise / win.daysInPeriod),
      transactionCount: currRes.rows[0].count,
      previousPeriod: {
        totalIncomePaise: prevIncomePaise,
        totalExpensePaise: prevExpensePaise,
        netSavingsPaise: prevIncomePaise - prevExpensePaise,
      },
      categoryBreakdown,
      subPeriods,
      monthlyTrend,
    });
  } catch (err) {
    console.error('GET /api/reports error:', err);
    res.status(500).json({ error: 'Failed to generate financial report' });
  }
});

// EMIs (Monthly Recurring Loan Options & Reminder Schedule)
function mapEmi(row) {
  const emiAmountPaise = Number(row.emi_amount_paise);
  const principalPaise = Number(row.principal_paise);
  const tenureMonths = Number(row.tenure_months);
  const paidMonths = Math.min(tenureMonths, Number(row.paid_months));
  const remainingMonths = Math.max(0, tenureMonths - paidMonths);
  const outstandingBalancePaise = remainingMonths * emiAmountPaise;
  const progressPct = tenureMonths > 0 ? Math.round((paidMonths / tenureMonths) * 100) : 0;

  return {
    id: row.id,
    title: row.title,
    lender: row.lender,
    principalPaise,
    emiAmountPaise,
    interestRate: Number(row.interest_rate),
    tenureMonths,
    paidMonths,
    remainingMonths,
    outstandingBalancePaise,
    progressPct,
    dueDay: Number(row.due_day),
    startDate:
      typeof row.start_date === 'string'
        ? row.start_date.slice(0, 10)
        : row.start_date.toISOString().slice(0, 10),
    reminderEnabled: Boolean(row.reminder_enabled),
    reminderDaysBefore: Number(row.reminder_days_before),
    lastPaidMonth: row.last_paid_month ?? null,
    expenseLoggedForLastPaidMonth: Boolean(row.expense_logged),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function resolveEmiExpenseCategoryId(client, userId) {
  const { rows } = await client.query(
    `SELECT id FROM categories
     WHERE user_id = $1 AND type = 'expense' AND is_archived = FALSE
     ORDER BY
       CASE
         WHEN LOWER(name) = 'emi' THEN 0
         WHEN LOWER(name) = 'bills' THEN 1
         WHEN LOWER(name) = 'other' THEN 2
         ELSE 3
       END,
       id ASC
     LIMIT 1`,
    [userId]
  );
  if (rows.length > 0) return rows[0].id;

  const inserted = await client.query(
    `INSERT INTO categories (user_id, name, type, icon, color, is_default)
     VALUES ($1, 'EMI', 'expense', 'receipt', '#ef4444', FALSE)
     ON CONFLICT (COALESCE(user_id, 0), LOWER(name), type) DO UPDATE SET is_archived = FALSE
     RETURNING id`,
    [userId]
  );
  return inserted.rows[0].id;
}

function parseEmiPayload(body) {
  const title = String(body?.title ?? '').trim();
  const lender = String(body?.lender ?? '').trim();
  const emiAmountPaise = Number(body?.emiAmountPaise);
  const tenureMonths = Number(body?.tenureMonths);
  const paidMonths = body?.paidMonths !== undefined ? Number(body.paidMonths) : 0;
  const rawPrincipal = body?.principalPaise;
  const principalPaise =
    rawPrincipal === undefined || rawPrincipal === null || rawPrincipal === ''
      ? emiAmountPaise * tenureMonths
      : Number(rawPrincipal);
  const interestRate =
    body?.interestRate === undefined || body?.interestRate === null || body?.interestRate === ''
      ? 0
      : Number(body.interestRate);
  const dueDay = Number(body?.dueDay);
  const startDate = String(body?.startDate ?? '');
  const reminderEnabled =
    body?.reminderEnabled !== undefined ? Boolean(body.reminderEnabled) : true;
  const reminderDaysBefore =
    body?.reminderDaysBefore !== undefined ? Number(body.reminderDaysBefore) : 1;

  if (!title || title.length < 2) return { error: 'EMI title must be at least 2 characters' };
  if (!Number.isInteger(emiAmountPaise) || emiAmountPaise <= 0) {
    return { error: 'Monthly EMI amount must be greater than zero' };
  }
  if (!Number.isInteger(tenureMonths) || tenureMonths <= 0 || tenureMonths > 600) {
    return { error: 'Tenure must be between 1 and 600 months' };
  }
  if (!Number.isInteger(paidMonths) || paidMonths < 0 || paidMonths > tenureMonths) {
    return { error: 'Paid months must be between 0 and tenure months' };
  }
  if (!Number.isInteger(principalPaise) || principalPaise <= 0) {
    return { error: 'Loan amount must be greater than zero' };
  }
  if (!Number.isFinite(interestRate) || interestRate < 0 || interestRate > 100) {
    return { error: 'Interest rate must be between 0 and 100%' };
  }
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
    return { error: 'Monthly due date must be between day 1 and day 31' };
  }
  if (!isValidIsoDate(startDate)) {
    return { error: 'Valid start date is required' };
  }
  if (!Number.isInteger(reminderDaysBefore) || reminderDaysBefore < 0 || reminderDaysBefore > 15) {
    return { error: 'Reminder days before must be between 0 and 15' };
  }

  return {
    data: {
      title,
      lender,
      principalPaise,
      emiAmountPaise,
      interestRate: Number(interestRate.toFixed(2)),
      tenureMonths,
      paidMonths,
      dueDay,
      startDate,
      reminderEnabled,
      reminderDaysBefore,
    },
  };
}

app.get('/api/emis', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT e.*,
              EXISTS (
                SELECT 1 FROM transactions t
                WHERE t.user_id = e.user_id
                  AND t.emi_id = e.id
                  AND e.last_paid_month IS NOT NULL
                  AND t.emi_month = e.last_paid_month
              ) AS expense_logged
       FROM emis e
       WHERE e.user_id = $1
       ORDER BY e.is_active DESC, e.due_day ASC, e.id DESC`,
      [req.user.id]
    );
    res.json(rows.map(mapEmi));
  } catch (err) {
    console.error('GET /api/emis error:', err);
    res.status(500).json({ error: 'Failed to load EMIs' });
  }
});

app.post('/api/emis', requireAuth, async (req, res) => {
  try {
    const parsed = parseEmiPayload(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const d = parsed.data;
    const isActive = d.paidMonths < d.tenureMonths;

    const { rows } = await pool.query(
      `INSERT INTO emis (
         user_id, title, lender, principal_paise, emi_amount_paise,
         interest_rate, tenure_months, paid_months, due_day, start_date,
         reminder_enabled, reminder_days_before, is_active
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::date, $11, $12, $13)
       RETURNING *`,
      [
        req.user.id,
        d.title,
        d.lender,
        d.principalPaise,
        d.emiAmountPaise,
        d.interestRate,
        d.tenureMonths,
        d.paidMonths,
        d.dueDay,
        d.startDate,
        d.reminderEnabled,
        d.reminderDaysBefore,
        isActive,
      ]
    );

    res.status(201).json(mapEmi(rows[0]));
  } catch (err) {
    console.error('POST /api/emis error:', err);
    res.status(500).json({ error: 'Failed to create EMI' });
  }
});

app.patch('/api/emis/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid EMI id' });
    }

    if (req.body?.action === 'mark_paid') {
      const month = String(req.body?.month ?? new Date().toISOString().slice(0, 7));
      if (!isValidMonthKey(month)) {
        return res.status(400).json({ error: 'Invalid month format' });
      }
      const dateStr = isValidIsoDate(String(req.body?.date ?? ''))
        ? String(req.body.date)
        : new Date().toISOString().slice(0, 10);
      const paymentMode = VALID_MODES.has(String(req.body?.paymentMode ?? ''))
        ? String(req.body.paymentMode)
        : 'upi';

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const existingRes = await client.query(
          'SELECT * FROM emis WHERE id = $1 AND user_id = $2 FOR UPDATE',
          [id, req.user.id]
        );
        if (existingRes.rows.length === 0) {
          await client.query('ROLLBACK');
          return res.status(404).json({ error: 'EMI not found' });
        }
        const existing = existingRes.rows[0];
        let updatedRow = existing;

        if (existing.last_paid_month !== month) {
          const nextPaid = Math.min(existing.tenure_months, existing.paid_months + 1);
          const nextActive = nextPaid < existing.tenure_months;
          const updRes = await client.query(
            `UPDATE emis
             SET paid_months = $1, last_paid_month = $2, is_active = $3, updated_at = NOW()
             WHERE id = $4 AND user_id = $5
             RETURNING *`,
            [nextPaid, month, nextActive, id, req.user.id]
          );
          updatedRow = updRes.rows[0];
        }

        const txExistsRes = await client.query(
          'SELECT id FROM transactions WHERE user_id = $1 AND emi_id = $2 AND emi_month = $3 LIMIT 1',
          [req.user.id, id, month]
        );

        if (txExistsRes.rows.length === 0) {
          const categoryId = await resolveEmiExpenseCategoryId(client, req.user.id);
          const note = existing.lender
            ? `EMI: ${existing.title} (${existing.lender})`
            : `EMI: ${existing.title}`;
          await client.query(
            `INSERT INTO transactions (user_id, type, amount_paise, date, category_id, payment_mode, note, emi_id, emi_month)
             VALUES ($1, 'expense', $2, $3::date, $4, $5, $6, $7, $8)`,
            [
              req.user.id,
              existing.emi_amount_paise,
              dateStr,
              categoryId,
              paymentMode,
              note,
              id,
              month,
            ]
          );
        }

        await client.query('COMMIT');
        return res.json(mapEmi({ ...updatedRow, expense_logged: true }));
      } catch (txErr) {
        await client.query('ROLLBACK').catch(() => {});
        throw txErr;
      } finally {
        client.release();
      }
    }

    if (req.body?.action === 'unmark_paid') {
      const month = String(req.body?.month ?? new Date().toISOString().slice(0, 7));
      if (!isValidMonthKey(month)) {
        return res.status(400).json({ error: 'Invalid month format' });
      }
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const existingRes = await client.query(
          'SELECT * FROM emis WHERE id = $1 AND user_id = $2 FOR UPDATE',
          [id, req.user.id]
        );
        if (existingRes.rows.length === 0) {
          await client.query('ROLLBACK');
          return res.status(404).json({ error: 'EMI not found' });
        }
        const existing = existingRes.rows[0];
        await client.query(
          'DELETE FROM transactions WHERE user_id = $1 AND emi_id = $2 AND emi_month = $3',
          [req.user.id, id, month]
        );

        let updatedRow = existing;
        if (existing.last_paid_month === month) {
          const prevPaid = Math.max(0, existing.paid_months - 1);
          const updRes = await client.query(
            `UPDATE emis
             SET paid_months = $1, last_paid_month = NULL, is_active = TRUE, updated_at = NOW()
             WHERE id = $2 AND user_id = $3
             RETURNING *`,
            [prevPaid, id, req.user.id]
          );
          updatedRow = updRes.rows[0];
        }
        await client.query('COMMIT');
        return res.json(mapEmi({ ...updatedRow, expense_logged: false }));
      } catch (txErr) {
        await client.query('ROLLBACK').catch(() => {});
        throw txErr;
      } finally {
        client.release();
      }
    }

    const parsed = parseEmiPayload(req.body);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const d = parsed.data;
    const isActive =
      req.body?.isActive !== undefined
        ? Boolean(req.body.isActive) && d.paidMonths < d.tenureMonths
        : d.paidMonths < d.tenureMonths;

    const { rows } = await pool.query(
      `UPDATE emis
       SET title = $1, lender = $2, principal_paise = $3, emi_amount_paise = $4,
           interest_rate = $5, tenure_months = $6, paid_months = $7, due_day = $8,
           start_date = $9::date, reminder_enabled = $10, reminder_days_before = $11,
           is_active = $12, updated_at = NOW()
       WHERE id = $13 AND user_id = $14
       RETURNING *`,
      [
        d.title,
        d.lender,
        d.principalPaise,
        d.emiAmountPaise,
        d.interestRate,
        d.tenureMonths,
        d.paidMonths,
        d.dueDay,
        d.startDate,
        d.reminderEnabled,
        d.reminderDaysBefore,
        isActive,
        id,
        req.user.id,
      ]
    );

    if (rows.length === 0) return res.status(404).json({ error: 'EMI not found' });
    res.json(mapEmi(rows[0]));
  } catch (err) {
    console.error('PATCH /api/emis/:id error:', err);
    res.status(500).json({ error: 'Failed to update EMI' });
  }
});

app.delete('/api/emis/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid EMI id' });
    }
    const delRes = await pool.query(
      'DELETE FROM emis WHERE id = $1 AND user_id = $2 RETURNING id',
      [id, req.user.id]
    );
    if (delRes.rowCount === 0) return res.status(404).json({ error: 'EMI not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/emis/:id error:', err);
    res.status(500).json({ error: 'Failed to delete EMI' });
  }
});

// ---------------- AI (Gemini Free API) ----------------

const CATEGORY_ALIAS_MAP = {
  petrol: 'Fuel',
  diesel: 'Fuel',
  cng: 'Fuel',
  gas: 'Fuel',
  lunch: 'Food',
  dinner: 'Food',
  breakfast: 'Food',
  coffee: 'Food',
  tea: 'Food',
  swiggy: 'Food',
  zomato: 'Food',
  restaurant: 'Food',
  grocery: 'Groceries',
  vegetables: 'Groceries',
  milk: 'Groceries',
  blinkit: 'Groceries',
  zepto: 'Groceries',
  electricity: 'Bills',
  wifi: 'Bills',
  broadband: 'Bills',
  recharge: 'Bills',
  rent: 'Bills',
  dress: 'Shopping',
  shirt: 'Shopping',
  clothes: 'Shopping',
  shoes: 'Shopping',
  amazon: 'Shopping',
  flipkart: 'Shopping',
  uber: 'Travel',
  ola: 'Travel',
  cab: 'Travel',
  metro: 'Travel',
  flight: 'Travel',
  doctor: 'Health',
  medicine: 'Health',
  pharmacy: 'Health',
  gym: 'Health',
  movie: 'Entertainment',
  netflix: 'Entertainment',
  spotify: 'Entertainment',
  salary: 'Salary',
};

function resolveChatDateRange(lowerMsg, scope) {
  const now = new Date();
  const fmt = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  if (scope === 'last_month' || (scope === 'auto' && /\blast\s+month\b|\bprevious\s+month\b/.test(lowerMsg))) {
    const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const last = new Date(now.getFullYear(), now.getMonth(), 0);
    return {
      label: `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}`,
      startDate: fmt(first),
      endDate: fmt(last),
    };
  }

  if (scope === 'auto') {
    if (/\btoday\b/.test(lowerMsg)) {
      const t = fmt(now);
      return { label: `Today (${t})`, startDate: t, endDate: t };
    }
    if (/\byesterday\b/.test(lowerMsg)) {
      const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      const yStr = fmt(y);
      return { label: `Yesterday (${yStr})`, startDate: yStr, endDate: yStr };
    }
    if (/\bthis\s+week\b/.test(lowerMsg)) {
      const day = now.getDay();
      const diffToMon = day === 0 ? -6 : 1 - day;
      const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMon);
      const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
      return { label: 'This Week', startDate: fmt(mon), endDate: fmt(sun) };
    }
    if (/\bthis\s+year\b|\byearly\b/.test(lowerMsg)) {
      const yr = now.getFullYear();
      return { label: `Year ${yr}`, startDate: `${yr}-01-01`, endDate: `${yr}-12-31` };
    }
  }

  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return {
    label: `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}`,
    startDate: fmt(first),
    endDate: fmt(last),
  };
}

async function buildFilteredExpenseContext(userId, latestMessage, options = {}) {
  const scope = ['auto', 'this_month', 'last_month', 'none'].includes(options.scope)
    ? options.scope
    : 'auto';

  if (scope === 'none') {
    return { contextText: '', contextSummary: 'No financial data sent' };
  }

  const lowerMsg = latestMessage.toLowerCase();
  const range = resolveChatDateRange(lowerMsg, scope);
  const pinnedCategory =
    typeof options.categoryFilter === 'string' && options.categoryFilter.trim()
      ? options.categoryFilter.trim()
      : null;

  // 1. EMI-only intent
  if (!pinnedCategory && /\b(emi|emis|loan|loans|installment|installments)\b/.test(lowerMsg)) {
    const { rows: emis } = await pool.query(
      `SELECT title, emi_amount_paise, due_day, paid_months, tenure_months, last_paid_month
       FROM emis
       WHERE user_id = $1 AND is_active = TRUE
       ORDER BY due_day ASC`,
      [userId]
    );
    const monthKey = new Date().toISOString().slice(0, 7);
    const lines = emis.map(
      (e) =>
        `${e.title}: ₹${(Number(e.emi_amount_paise) / 100).toFixed(0)}/mo | due ${e.due_day}th | ${e.paid_months}/${e.tenure_months} paid | ${
          e.last_paid_month === monthKey ? 'paid' : 'due'
        }`
    );
    return {
      contextText: lines.length > 0 ? `Active EMIs:\n${lines.join('\n')}` : 'Active EMIs: None',
      contextSummary: `Filtered: Active EMIs (${emis.length})`,
    };
  }

  // 1b. Savings Goals & Mutual Funds intent (Goal & SIP Advisor)
  if (!pinnedCategory && /\b(saving|savings|goal|goals|tour|fund|funds|sip|sips|mutual)\b/.test(lowerMsg)) {
    const [goalsRes, totalsRes] = await Promise.all([
      pool.query(
        `SELECT name, kind, current_amount_paise, target_amount_paise, monthly_sip_paise, target_date
         FROM savings_goals
         WHERE user_id = $1 AND is_archived = FALSE
         ORDER BY id DESC`,
        [userId]
      ),
      pool.query(
        `SELECT
           COALESCE(SUM(CASE WHEN type = 'income' THEN amount_paise ELSE 0 END), 0) AS income_paise,
           COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_paise ELSE 0 END), 0) AS expense_paise
         FROM transactions
         WHERE user_id = $1 AND date >= $2 AND date <= $3`,
        [userId, range.startDate, range.endDate]
      ),
    ]);
    const t = totalsRes.rows[0] || {};
    const bal = ((Number(t.income_paise || 0) - Number(t.expense_paise || 0)) / 100).toFixed(0);
    const goalLines = goalsRes.rows.map((g) => {
      const curr = (Number(g.current_amount_paise || 0) / 100).toFixed(0);
      const tgt = g.target_amount_paise ? `Target ₹${(Number(g.target_amount_paise) / 100).toFixed(0)}` : 'No target';
      const sip = g.monthly_sip_paise ? `SIP ₹${(Number(g.monthly_sip_paise) / 100).toFixed(0)}/mo` : '';
      const dt = g.target_date ? `Due ${g.target_date.toISOString().slice(0, 10)}` : '';
      return `${g.name} (${g.kind}): Saved/Invested ₹${curr} | ${tgt}${sip ? ` | ${sip}` : ''}${dt ? ` | ${dt}` : ''}`;
    });
    return {
      contextText: [
        `Current Month (${range.label}) Remaining Balance: ₹${bal}`,
        goalLines.length > 0 ? `Savings & Mutual Funds:\n${goalLines.join('\n')}` : 'Savings & Mutual Funds: None yet',
      ].join('\n'),
      contextSummary: `Filtered: Savings & SIP Advisor`,
    };
  }

  // 2. Detect category from pinned filter or user message
  const { rows: catRows } = await pool.query(
    `SELECT id, name, type FROM categories WHERE user_id = $1 AND is_archived = FALSE`,
    [userId]
  );

  let matchedCat = null;
  if (pinnedCategory) {
    matchedCat = catRows.find((c) => c.name.toLowerCase() === pinnedCategory.toLowerCase()) || null;
  }
  if (!matchedCat && scope === 'auto') {
    matchedCat = catRows.find((c) => new RegExp(`\\b${c.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lowerMsg)) || null;
    if (!matchedCat) {
      for (const [alias, targetName] of Object.entries(CATEGORY_ALIAS_MAP)) {
        if (new RegExp(`\\b${alias}\\b`, 'i').test(lowerMsg)) {
          matchedCat = catRows.find((c) => c.name.toLowerCase() === targetName.toLowerCase()) || null;
          if (matchedCat) break;
        }
      }
    }
  }

  const wantsList = /\b(list|show|entries|transactions|when|details|history|recent)\b/.test(lowerMsg);

  // 3. Category-filtered minimal query (saves maximum tokens!)
  if (matchedCat) {
    const aggRes = await pool.query(
      `SELECT COALESCE(SUM(amount_paise), 0) AS total_paise, COUNT(*) AS cnt
       FROM transactions
       WHERE user_id = $1 AND category_id = $2 AND date >= $3 AND date <= $4`,
      [userId, matchedCat.id, range.startDate, range.endDate]
    );
    const totalInr = (Number(aggRes.rows[0]?.total_paise || 0) / 100).toFixed(2);
    const count = Number(aggRes.rows[0]?.cnt || 0);

    const parts = [`Period: ${range.label} | Category: ${matchedCat.name} (${matchedCat.type}) | Total: ₹${totalInr} | Entries: ${count}`];

    if (wantsList && count > 0) {
      const listRes = await pool.query(
        `SELECT date::text AS date, amount_paise, payment_mode, note
         FROM transactions
         WHERE user_id = $1 AND category_id = $2 AND date >= $3 AND date <= $4
         ORDER BY date DESC, id DESC
         LIMIT 10`,
        [userId, matchedCat.id, range.startDate, range.endDate]
      );
      parts.push(
        'Entries:\n' +
          listRes.rows
            .map(
              (r) =>
                `${r.date} | ₹${(Number(r.amount_paise) / 100).toFixed(0)} | ${r.payment_mode}${
                  r.note ? ` | ${r.note}` : ''
                }`
            )
            .join('\n')
      );
    }

    return {
      contextText: parts.join('\n'),
      contextSummary: `Filtered: ${matchedCat.name} · ${range.label}`,
    };
  }

  // 4. Period summary (1-line totals + top 5 categories; optional recent 8 rows only if asked)
  const [totalsRes, topCatsRes] = await Promise.all([
    pool.query(
      `SELECT
         COALESCE(SUM(CASE WHEN type = 'income' THEN amount_paise ELSE 0 END), 0) AS income_paise,
         COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_paise ELSE 0 END), 0) AS expense_paise,
         COUNT(*) AS tx_count
       FROM transactions
       WHERE user_id = $1 AND date >= $2 AND date <= $3`,
      [userId, range.startDate, range.endDate]
    ),
    pool.query(
      `SELECT c.name, SUM(t.amount_paise) AS total_paise, COUNT(*) AS cnt
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
       WHERE t.user_id = $1 AND t.type = 'expense' AND t.date >= $2 AND t.date <= $3
       GROUP BY c.name
       ORDER BY total_paise DESC
       LIMIT 5`,
      [userId, range.startDate, range.endDate]
    ),
  ]);

  const totals = totalsRes.rows[0] || {};
  const inc = (Number(totals.income_paise || 0) / 100).toFixed(0);
  const exp = (Number(totals.expense_paise || 0) / 100).toFixed(0);
  const net = ((Number(totals.income_paise || 0) - Number(totals.expense_paise || 0)) / 100).toFixed(0);
  const topCats = topCatsRes.rows
    .map((r) => `${r.name}: ₹${(Number(r.total_paise) / 100).toFixed(0)} (${r.cnt})`)
    .join(', ');

  const lines = [
    `Period: ${range.label} | Income: ₹${inc} | Expenses: ₹${exp} | Net: ₹${net} | Tx: ${totals.tx_count || 0}`,
    topCats ? `Top Expenses: ${topCats}` : 'Top Expenses: None',
  ];

  if (wantsList) {
    const recentRes = await pool.query(
      `SELECT t.date::text AS date, t.type, t.amount_paise, c.name AS category_name, t.note
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
       WHERE t.user_id = $1 AND t.date >= $2 AND t.date <= $3
       ORDER BY t.date DESC, t.id DESC
       LIMIT 8`,
      [userId, range.startDate, range.endDate]
    );
    if (recentRes.rows.length > 0) {
      lines.push(
        'Recent:\n' +
          recentRes.rows
            .map(
              (r) =>
                `${r.date} | ${r.type} | ₹${(Number(r.amount_paise) / 100).toFixed(0)} | ${r.category_name}${
                  r.note ? ` | ${r.note}` : ''
                }`
            )
            .join('\n')
      );
    }
  }

  return {
    contextText: lines.join('\n'),
    contextSummary: `Filtered: Summary · ${range.label}`,
  };
}

app.get('/api/ai/models', requireAuth, async (req, res) => {
  try {
    const forceRefresh = req.query.refresh === 'true';
    const [geminiModels, groqModels] = await Promise.all([
      getModelAvailability(forceRefresh),
      getGroqModelAvailability(forceRefresh),
    ]);
    const geminiInfo = { configured: isGeminiConfigured(), models: geminiModels };
    const groqInfo = { configured: isGroqConfigured(), models: groqModels };
    const active = req.query.provider === 'groq' ? groqInfo : geminiInfo;

    res.json({
      configured: active.configured,
      models: active.models,
      gemini: geminiInfo,
      groq: groqInfo,
    });
  } catch (err) {
    console.error('GET /api/ai/models error:', err);
    res.status(500).json({ error: 'Failed to inspect AI model availability' });
  }
});

app.post('/api/ai/chat', requireAuth, async (req, res) => {
  try {
    const provider = req.body?.provider === 'groq' ? 'groq' : 'gemini';

    if (provider === 'groq' && !isGroqConfigured()) {
      return res.status(503).json({
        error: 'GROQ_API_KEY is not configured on the server.',
      });
    }
    if (provider === 'gemini' && !isGeminiConfigured()) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
      });
    }

    const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const messages = rawMessages
      .filter(
        (m) =>
          m &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string' &&
          m.content.trim().length > 0
      )
      .slice(-6); // Trim history to last 6 turns to minimize token usage

    if (messages.length === 0 || messages[messages.length - 1].role !== 'user') {
      return res.status(400).json({ error: 'At least one user message is required.' });
    }

    const scope = req.body?.includeExpenseContext === false ? 'none' : req.body?.scope || 'auto';
    const categoryFilter = req.body?.categoryFilter || null;
    const language = req.body?.language === 'ml' ? 'ml' : 'en';
    const latestUserMsg = messages[messages.length - 1].content.trim();
    const runAsync = Boolean(req.body?.async) && !process.env.VERCEL;

    const executeAiChat = async () => {
      const { contextText, contextSummary } = await buildFilteredExpenseContext(
        req.user.id,
        latestUserMsg,
        { scope, categoryFilter }
      );

      let systemText = [
        'You are ExpenseTracker AI, a strict personal finance assistant dedicated ONLY to ExpenseTracker.',
        'Allowed topics: the user\'s expenses, income, categories, budgets, savings goals, mutual funds/SIPs, EMIs, financial reports, budgeting tips, and how to use ExpenseTracker.',
        'STRICT RULE: If the user asks about ANYTHING outside personal finance or ExpenseTracker (e.g., coding, general knowledge, weather, movies, sports, recipes, politics, jokes, essays, etc.), DO NOT answer it. Politely reply in 1-2 sentences: "I can only help with ExpenseTracker and your personal finance questions (expenses, income, savings, EMIs, and budgets)."',
        language === 'ml'
          ? 'IMPORTANT: Reply in clear, natural Malayalam (മലയാളം). Use ₹ for Indian Rupees.'
          : 'Use ₹ for Indian Rupees. Answer concisely using only the provided filtered data; never invent numbers.',
      ].join('\n');

      if (contextText) {
        systemText += `\n\n${contextText}`;
      }

      let result;
      if (provider === 'groq') {
        result = await chatWithGroq({
          systemText,
          messages,
          temperature: 0.25,
          maxTokens: 512,
        });
      } else {
        const contents = messages.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content.trim() }],
        }));

        result = await generateWithFallback({
          systemInstruction: {
            parts: [{ text: systemText }],
          },
          contents,
          generationConfig: {
            temperature: 0.25,
            maxOutputTokens: 512,
          },
        });
      }

      return { ...result, contextSummary };
    };

    if (runAsync) {
      const insRes = await pool.query(
        `INSERT INTO ai_chat_jobs (user_id, question, provider, status)
         VALUES ($1, $2, $3, 'pending')
         RETURNING id`,
        [req.user.id, latestUserMsg, provider]
      );
      const jobId = insRes.rows[0].id;

      setImmediate(async () => {
        try {
          const out = await executeAiChat();
          await pool.query(
            `UPDATE ai_chat_jobs
             SET status = 'completed', reply = $1, model_used = $2, context_summary = $3, completed_at = NOW()
             WHERE id = $4`,
            [out.text, out.modelUsed, out.contextSummary, jobId]
          );
        } catch (bgErr) {
          await pool.query(
            `UPDATE ai_chat_jobs
             SET status = 'failed', error_message = $1, completed_at = NOW()
             WHERE id = $2`,
            [bgErr instanceof Error ? bgErr.message : 'AI request failed', jobId]
          );
        }
      });

      return res.status(202).json({
        jobId,
        status: 'pending',
        provider,
      });
    }

    const out = await executeAiChat();
    const savedRes = await pool.query(
      `INSERT INTO ai_chat_jobs (user_id, question, reply, provider, model_used, context_summary, status, notified, completed_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'completed', TRUE, NOW())
       RETURNING id`,
      [req.user.id, latestUserMsg, out.text, provider, out.modelUsed, out.contextSummary]
    );

    res.json({
      jobId: savedRes.rows[0].id,
      reply: out.text,
      modelUsed: out.modelUsed,
      provider,
      usage: out.usage,
      rateLimits: out.rateLimits ?? null,
      contextSummary: out.contextSummary,
    });
  } catch (err) {
    console.error('POST /api/ai/chat error:', err);
    const status = err.status || 500;
    res.status(status).json({
      error: err.message || 'Failed to generate AI chat response',
    });
  }
});

app.get('/api/ai/chat-jobs', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, question, reply, provider, model_used, context_summary, status, error_message, notified, created_at, completed_at
       FROM (
         SELECT * FROM ai_chat_jobs
         WHERE user_id = $1
         ORDER BY id DESC
         LIMIT 20
       ) sub
       ORDER BY id ASC`,
      [req.user.id]
    );
    res.json({
      jobs: rows.map((r) => ({
        id: r.id,
        question: r.question,
        reply: r.reply,
        provider: r.provider,
        modelUsed: r.model_used,
        contextSummary: r.context_summary,
        status: r.status,
        errorMessage: r.error_message,
        notified: Boolean(r.notified),
        createdAt: r.created_at,
        completedAt: r.completed_at,
      })),
    });
  } catch (err) {
    console.error('GET /api/ai/chat-jobs error:', err);
    res.status(500).json({ error: 'Failed to load AI chat jobs' });
  }
});

app.post('/api/ai/chat-jobs/ack', requireAuth, async (req, res) => {
  try {
    const jobIds = Array.isArray(req.body?.jobIds)
      ? req.body.jobIds.map(Number).filter((n) => Number.isInteger(n) && n > 0)
      : [];
    if (jobIds.length > 0) {
      await pool.query(
        'UPDATE ai_chat_jobs SET notified = TRUE WHERE user_id = $1 AND id = ANY($2::int[])',
        [req.user.id, jobIds]
      );
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('POST /api/ai/chat-jobs/ack error:', err);
    res.status(500).json({ error: 'Failed to acknowledge AI notifications' });
  }
});

app.delete('/api/ai/chat-jobs', requireAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM ai_chat_jobs WHERE user_id = $1', [req.user.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/ai/chat-jobs error:', err);
    res.status(500).json({ error: 'Failed to clear AI chat history' });
  }
});

app.post('/api/ai/categorize-expense', requireAuth, async (req, res) => {
  try {
    const requestedProvider = req.body?.provider === 'groq' ? 'groq' : 'gemini';
    const hasGemini = isGeminiConfigured();
    const hasGroq = isGroqConfigured();

    if (!hasGemini && !hasGroq) {
      return res.status(503).json({
        error: 'Neither GEMINI_API_KEY nor GROQ_API_KEY is configured on the server.',
      });
    }

    const note = String(req.body?.note ?? '').trim();
    const type = VALID_TYPES.has(req.body?.type) ? req.body.type : 'expense';
    const amountRupees = Number(req.body?.amountRupees ?? 0);

    if (!note) {
      return res.status(400).json({ error: 'Note is required for categorization.' });
    }

    const { rows: catRows } = await pool.query(
      `SELECT name FROM categories
       WHERE user_id = $1 AND type = $2 AND is_archived = FALSE
       ORDER BY id ASC`,
      [req.user.id, type]
    );
    const categoryNames = catRows.map((r) => r.name);

    const prompt = [
      `Categorize this ${type} transaction.`,
      `Note: "${note}"`,
      Number.isFinite(amountRupees) && amountRupees > 0 ? `Amount: ₹${amountRupees}` : '',
      `Existing active ${type} categories: ${categoryNames.length > 0 ? categoryNames.join(', ') : 'None'}`,
      '',
      'Return ONLY a JSON object with keys: matchedCategory (string or null), suggestedNewCategory (string or null), confidence (number 0 to 1).',
      'Rules:',
      '1. If one of the existing specific categories (excluding "Other") is a clear, natural match, set matchedCategory to that EXACT existing category name and suggestedNewCategory to null.',
      '2. NEVER pick "Other" if a more specific 1-2 word category (such as "Coffee", "Clothing", "Pets", "Subscriptions", "Rent", "Fitness", "Books", "Gifts", "Beauty", "Electronics", "Education") fits the spend better than the existing categories — in that case set matchedCategory to null and set suggestedNewCategory to that concise 1-2 word Title Case category name.',
      '3. Set confidence between 0 and 1.',
    ]
      .filter(Boolean)
      .join('\n');

    const runGemini = async () => {
      const r = await generateWithFallback({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              matchedCategory: { type: 'STRING', nullable: true },
              suggestedNewCategory: { type: 'STRING', nullable: true },
              confidence: { type: 'NUMBER' },
            },
            required: ['matchedCategory', 'suggestedNewCategory', 'confidence'],
          },
        },
      });
      return { ...r, provider: 'gemini' };
    };

    const runGroq = async () => {
      const r = await chatWithGroq({
        systemText: 'You are a transaction categorization assistant. Output valid JSON only.',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.1,
        maxTokens: 150,
        jsonMode: true,
      });
      return { ...r, provider: 'groq' };
    };

    const order =
      requestedProvider === 'groq'
        ? [hasGroq ? runGroq : null, hasGemini ? runGemini : null].filter(Boolean)
        : [hasGemini ? runGemini : null, hasGroq ? runGroq : null].filter(Boolean);

    let result = null;
    let lastErr = null;
    for (const fn of order) {
      try {
        result = await fn();
        break;
      } catch (e) {
        lastErr = e;
      }
    }

    if (!result) {
      throw lastErr || new Error('Failed to categorize expense');
    }

    const { text, modelUsed, provider: usedProvider } = result;

    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return res.status(502).json({ error: 'Invalid JSON returned by AI model.' });
    }

    const rawMatched =
      typeof parsed.matchedCategory === 'string' ? parsed.matchedCategory.trim() : '';
    const exactMatch = categoryNames.find(
      (c) => c.toLowerCase() === rawMatched.toLowerCase()
    ) ?? null;

    let suggestedNewCategory = null;
    if (!exactMatch && typeof parsed.suggestedNewCategory === 'string') {
      const cleaned = parsed.suggestedNewCategory.trim().slice(0, 32);
      if (cleaned) {
        const alreadyExists = categoryNames.find(
          (c) => c.toLowerCase() === cleaned.toLowerCase()
        );
        if (alreadyExists) {
          return res.json({
            matchedCategory: alreadyExists,
            suggestedNewCategory: null,
            confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0.7)),
            modelUsed,
            provider: usedProvider,
          });
        }
        suggestedNewCategory = cleaned;
      }
    }

    res.json({
      matchedCategory: exactMatch,
      suggestedNewCategory,
      confidence: Math.max(0, Math.min(1, Number(parsed.confidence) || 0.7)),
      modelUsed,
      provider: usedProvider,
    });
  } catch (err) {
    console.error('POST /api/ai/categorize-expense error:', err);
    const status = err.status || 500;
    res.status(status).json({
      error: err.message || 'Failed to categorize expense',
    });
  }
});

app.use((err, _req, res, _next) => {
  console.error('Unhandled API error:', err);
  res.status(500).json({ error: 'Something went wrong on the server. Please try again.' });
});

if (!process.env.VERCEL) {
  initDb()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`ExpenseTracker API listening on http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Database initialization failed:', err);
      process.exit(1);
    });
}

export default app;
