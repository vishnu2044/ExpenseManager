import dns from 'node:dns';
import dotenv from 'dotenv';
import pg from 'pg';

// Prefer IPv4 DNS results so pg does not hang on dual-stack/IPv6 routes to Neon
dns.setDefaultResultOrder('ipv4first');

dotenv.config({ path: new URL('./.env', import.meta.url) });

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set in server/.env');
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false,
  },
});

export const DEFAULT_CATEGORIES = [
  // Expense defaults
  { name: 'Food', type: 'expense', icon: 'utensils', color: '#f97316' },
  { name: 'Fuel', type: 'expense', icon: 'fuel', color: '#ef4444' },
  { name: 'Groceries', type: 'expense', icon: 'shopping-basket', color: '#22c55e' },
  { name: 'Bills', type: 'expense', icon: 'receipt', color: '#eab308' },
  { name: 'Shopping', type: 'expense', icon: 'shopping-bag', color: '#a855f7' },
  { name: 'Travel', type: 'expense', icon: 'car', color: '#06b6d4' },
  { name: 'Health', type: 'expense', icon: 'heart-pulse', color: '#ec4899' },
  { name: 'Entertainment', type: 'expense', icon: 'film', color: '#6366f1' },
  { name: 'Other', type: 'expense', icon: 'circle-dot', color: '#64748b' },
  // Income defaults
  { name: 'Salary', type: 'income', icon: 'briefcase', color: '#10b981' },
  { name: 'Freelance', type: 'income', icon: 'laptop', color: '#3b82f6' },
  { name: 'Investment', type: 'income', icon: 'trending-up', color: '#8b5cf6' },
  { name: 'Gift', type: 'income', icon: 'gift', color: '#ec4899' },
  { name: 'Other', type: 'income', icon: 'circle-dot', color: '#64748b' },
];

export async function seedDefaultCategoriesForUser(client, userId) {
  for (const cat of DEFAULT_CATEGORIES) {
    await client.query(
      `INSERT INTO categories (user_id, name, type, icon, color, is_default)
       VALUES ($1, $2, $3, $4, $5, TRUE)
       ON CONFLICT (COALESCE(user_id, 0), LOWER(name), type) DO NOTHING`,
      [userId, cat.name, cat.type, cat.icon, cat.color]
    );
  }
}

export async function initDb() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        phone TEXT NOT NULL UNIQUE,
        pin_hash TEXT NOT NULL,
        pin_salt TEXT NOT NULL,
        monthly_budget_paise BIGINT CHECK (monthly_budget_paise IS NULL OR monthly_budget_paise > 0),
        biometric_enabled BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS salary_paise BIGINT CHECK (salary_paise IS NULL OR salary_paise > 0);`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS salary_day INTEGER CHECK (salary_day IS NULL OR (salary_day >= 1 AND salary_day <= 31));`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS last_salary_month TEXT;`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS categories (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
        icon TEXT NOT NULL DEFAULT 'circle-dot',
        color TEXT NOT NULL DEFAULT '#64748b',
        is_default BOOLEAN NOT NULL DEFAULT FALSE,
        is_archived BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`ALTER TABLE categories ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE CASCADE;`);
    await client.query(`ALTER TABLE categories DROP CONSTRAINT IF EXISTS categories_name_type_key;`);
    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_user_name_type
      ON categories (COALESCE(user_id, 0), LOWER(name), type);
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS transactions (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
        amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
        date DATE NOT NULL,
        category_id INTEGER NOT NULL REFERENCES categories(id),
        payment_mode TEXT NOT NULL CHECK (payment_mode IN ('upi', 'cash', 'card', 'net_banking')),
        note TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE CASCADE;`);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions (date DESC, id DESC);
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_transactions_user_date ON transactions (user_id, date DESC, id DESC);
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_transactions_category ON transactions (category_id);
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS emis (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        lender TEXT NOT NULL DEFAULT '',
        principal_paise BIGINT NOT NULL CHECK (principal_paise > 0),
        emi_amount_paise BIGINT NOT NULL CHECK (emi_amount_paise > 0),
        interest_rate NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (interest_rate >= 0),
        tenure_months INTEGER NOT NULL CHECK (tenure_months > 0),
        paid_months INTEGER NOT NULL DEFAULT 0 CHECK (paid_months >= 0),
        due_day INTEGER NOT NULL CHECK (due_day >= 1 AND due_day <= 31),
        start_date DATE NOT NULL,
        reminder_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        reminder_days_before INTEGER NOT NULL DEFAULT 1 CHECK (reminder_days_before >= 0 AND reminder_days_before <= 15),
        last_paid_month TEXT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_emis_user_active ON emis (user_id, is_active, due_day);
    `);

    await client.query(`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS emi_id INTEGER REFERENCES emis(id) ON DELETE SET NULL;`);
    await client.query(`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS emi_month TEXT;`);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_transactions_emi_month ON transactions (emi_id, emi_month);
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS savings_goals (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'goal' CHECK (kind IN ('goal', 'mutual_fund')),
        current_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (current_amount_paise >= 0),
        target_amount_paise BIGINT CHECK (target_amount_paise IS NULL OR target_amount_paise > 0),
        monthly_sip_paise BIGINT CHECK (monthly_sip_paise IS NULL OR monthly_sip_paise > 0),
        target_date DATE,
        note TEXT NOT NULL DEFAULT '',
        is_archived BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_savings_user ON savings_goals (user_id, is_archived, id DESC);
    `);

    await client.query(`ALTER TABLE transactions ADD COLUMN IF NOT EXISTS savings_goal_id INTEGER REFERENCES savings_goals(id) ON DELETE SET NULL;`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS ai_daily_usage (
        usage_date DATE NOT NULL DEFAULT CURRENT_DATE,
        provider TEXT NOT NULL,
        model_id TEXT NOT NULL,
        requests_count INTEGER NOT NULL DEFAULT 0,
        tokens_used BIGINT NOT NULL DEFAULT 0,
        rpd_limit INTEGER,
        rpd_remaining INTEGER,
        tpm_limit INTEGER,
        tpm_remaining INTEGER,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (usage_date, provider, model_id)
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS ai_chat_jobs (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        question TEXT NOT NULL,
        reply TEXT,
        provider TEXT NOT NULL DEFAULT 'gemini',
        model_used TEXT,
        context_summary TEXT,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed')),
        error_message TEXT,
        notified BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        completed_at TIMESTAMPTZ
      );
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_ai_chat_jobs_user ON ai_chat_jobs (user_id, id DESC);
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS category_budgets (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
        month TEXT NOT NULL,
        limit_paise BIGINT NOT NULL CHECK (limit_paise > 0),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (user_id, category_id, month)
      );
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_category_budgets_user_month ON category_budgets (user_id, month);
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS friend_ious (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        direction TEXT NOT NULL CHECK (direction IN ('lent', 'borrowed')),
        friend_name TEXT NOT NULL,
        amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
        tx_date DATE NOT NULL,
        remind_after_days INTEGER,
        remind_on_salary BOOLEAN NOT NULL DEFAULT FALSE,
        remind_date DATE,
        payment_mode TEXT NOT NULL DEFAULT 'upi' CHECK (payment_mode IN ('upi', 'cash', 'card', 'net_banking')),
        note TEXT NOT NULL DEFAULT '',
        is_settled BOOLEAN NOT NULL DEFAULT FALSE,
        settled_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_friend_ious_user ON friend_ious (user_id, is_settled, id DESC);
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS wallets (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'bank' CHECK (kind IN ('bank', 'cash', 'card', 'other')),
        balance_paise BIGINT NOT NULL DEFAULT 0,
        is_default BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await client.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_wallets_user_name
      ON wallets (user_id, LOWER(name));
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS wallet_transfers (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        from_wallet_id INTEGER REFERENCES wallets(id) ON DELETE SET NULL,
        to_wallet_id INTEGER REFERENCES wallets(id) ON DELETE SET NULL,
        amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
        action TEXT NOT NULL CHECK (action IN ('transfer', 'withdraw', 'deposit', 'adjust')),
        tx_date DATE NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_wallet_transfers_user ON wallet_transfers (user_id, id DESC);
    `);
  } finally {
    client.release();
  }
}

export async function recordAiDailyUsage({
  provider,
  modelId,
  tokens = 0,
  rpdLimit = null,
  rpdRemaining = null,
  tpmLimit = null,
  tpmRemaining = null,
}) {
  try {
    await pool.query(
      `INSERT INTO ai_daily_usage (
         usage_date, provider, model_id, requests_count, tokens_used,
         rpd_limit, rpd_remaining, tpm_limit, tpm_remaining, updated_at
       )
       VALUES (CURRENT_DATE, $1, $2, 1, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (usage_date, provider, model_id)
       DO UPDATE SET
         requests_count = ai_daily_usage.requests_count + 1,
         tokens_used = ai_daily_usage.tokens_used + EXCLUDED.tokens_used,
         rpd_limit = COALESCE(EXCLUDED.rpd_limit, ai_daily_usage.rpd_limit),
         rpd_remaining = COALESCE(EXCLUDED.rpd_remaining, ai_daily_usage.rpd_remaining),
         tpm_limit = COALESCE(EXCLUDED.tpm_limit, ai_daily_usage.tpm_limit),
         tpm_remaining = COALESCE(EXCLUDED.tpm_remaining, ai_daily_usage.tpm_remaining),
         updated_at = NOW()`,
      [provider, modelId, Math.max(0, Math.round(tokens)), rpdLimit, rpdRemaining, tpmLimit, tpmRemaining]
    );
  } catch (err) {
    console.warn('recordAiDailyUsage warning:', err.message);
  }
}

export async function getTodayAiUsage(provider) {
  try {
    const { rows } = await pool.query(
      `SELECT model_id, requests_count, tokens_used, rpd_limit, rpd_remaining, tpm_limit, tpm_remaining
       FROM ai_daily_usage
       WHERE usage_date = CURRENT_DATE AND provider = $1`,
      [provider]
    );
    return rows;
  } catch {
    return [];
  }
}
