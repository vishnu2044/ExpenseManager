import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import { initDb, pool } from './db.js';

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

// Categories
app.get('/api/categories', async (req, res) => {
  try {
    const includeArchived = req.query.includeArchived === 'true';
    const type = req.query.type;

    const conditions = [];
    const params = [];

    if (!includeArchived) {
      conditions.push('c.is_archived = FALSE');
    }
    if (type && VALID_TYPES.has(String(type))) {
      params.push(String(type));
      conditions.push(`c.type = $${params.length}`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await pool.query(
      `SELECT c.*, COUNT(t.id)::int AS transaction_count
       FROM categories c
       LEFT JOIN transactions t ON t.category_id = c.id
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

app.post('/api/categories', async (req, res) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    const type = String(req.body?.type ?? '');
    const icon = String(req.body?.icon ?? 'circle-dot').trim();
    const color = String(req.body?.color ?? '#64748b').trim();

    if (!name || !VALID_TYPES.has(type)) {
      return res.status(400).json({ error: 'Valid name and type (income|expense) are required' });
    }

    const { rows } = await pool.query(
      `INSERT INTO categories (name, type, icon, color, is_default)
       VALUES ($1, $2, $3, $4, FALSE)
       RETURNING *`,
      [name, type, icon, color]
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

app.patch('/api/categories/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid category id' });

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

    params.push(id);
    const { rows } = await pool.query(
      `UPDATE categories SET ${updates.join(', ')} WHERE id = $${params.length} RETURNING *`,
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

app.delete('/api/categories/:id', async (req, res) => {
  const client = await pool.connect();
  try {
    const id = Number(req.params.id);
    const reassignToId = req.query.reassignToId ? Number(req.query.reassignToId) : null;
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid category id' });

    const countRes = await client.query(
      'SELECT COUNT(*)::int AS cnt FROM transactions WHERE category_id = $1',
      [id]
    );
    const txCount = countRes.rows[0].cnt;

    if (txCount > 0 && !reassignToId) {
      return res.status(409).json({
        error: 'CATEGORY_IN_USE',
        transactionCount: txCount,
      });
    }

    await client.query('BEGIN');
    if (txCount > 0 && reassignToId) {
      if (reassignToId === id) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Cannot reassign to the same category' });
      }
      await client.query('UPDATE transactions SET category_id = $1 WHERE category_id = $2', [
        reassignToId,
        id,
      ]);
    }

    const delRes = await client.query('DELETE FROM categories WHERE id = $1 RETURNING id', [id]);
    if (delRes.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Category not found' });
    }

    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('DELETE /api/categories/:id error:', err);
    res.status(500).json({ error: 'Failed to delete category' });
  } finally {
    client.release();
  }
});

// Transactions
app.get('/api/transactions', async (req, res) => {
  try {
    const { month, startDate, endDate, type, categoryIds, paymentModes, q, limit } = req.query;

    const conditions = [];
    const params = [];

    if (month && /^\d{4}-\d{2}$/.test(String(month))) {
      params.push(String(month));
      conditions.push(`TO_CHAR(t.date, 'YYYY-MM') = $${params.length}`);
    } else {
      if (startDate) {
        params.push(String(startDate));
        conditions.push(`t.date >= $${params.length}::date`);
      }
      if (endDate) {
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
        `(t.note ILIKE $${pIdx} OR c.name ILIKE $${pIdx} OR (t.amount_paise / 100.0)::text ILIKE $${pIdx})`
      );
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Summary query over all matching rows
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

app.post('/api/transactions', async (req, res) => {
  try {
    const type = String(req.body?.type ?? '');
    const amountPaise = Number(req.body?.amountPaise);
    const date = String(req.body?.date ?? '');
    const categoryId = Number(req.body?.categoryId);
    const paymentMode = String(req.body?.paymentMode ?? '');
    const note = String(req.body?.note ?? '').trim();

    if (
      !VALID_TYPES.has(type) ||
      !Number.isInteger(amountPaise) ||
      amountPaise <= 0 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isInteger(categoryId) ||
      !VALID_MODES.has(paymentMode)
    ) {
      return res.status(400).json({ error: 'Invalid transaction payload' });
    }

    const insertRes = await pool.query(
      `INSERT INTO transactions (type, amount_paise, date, category_id, payment_mode, note)
       VALUES ($1, $2, $3::date, $4, $5, $6)
       RETURNING id`,
      [type, amountPaise, date, categoryId, paymentMode, note]
    );

    const { rows } = await pool.query(
      `SELECT t.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
       WHERE t.id = $1`,
      [insertRes.rows[0].id]
    );

    res.status(201).json(mapTransaction(rows[0]));
  } catch (err) {
    console.error('POST /api/transactions error:', err);
    res.status(500).json({ error: 'Failed to create transaction' });
  }
});

app.patch('/api/transactions/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid transaction id' });

    const type = String(req.body?.type ?? '');
    const amountPaise = Number(req.body?.amountPaise);
    const date = String(req.body?.date ?? '');
    const categoryId = Number(req.body?.categoryId);
    const paymentMode = String(req.body?.paymentMode ?? '');
    const note = String(req.body?.note ?? '').trim();

    if (
      !VALID_TYPES.has(type) ||
      !Number.isInteger(amountPaise) ||
      amountPaise <= 0 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isInteger(categoryId) ||
      !VALID_MODES.has(paymentMode)
    ) {
      return res.status(400).json({ error: 'Invalid transaction payload' });
    }

    const updateRes = await pool.query(
      `UPDATE transactions
       SET type = $1, amount_paise = $2, date = $3::date, category_id = $4, payment_mode = $5, note = $6, updated_at = NOW()
       WHERE id = $7
       RETURNING id`,
      [type, amountPaise, date, categoryId, paymentMode, note, id]
    );

    if (updateRes.rowCount === 0) return res.status(404).json({ error: 'Transaction not found' });

    const { rows } = await pool.query(
      `SELECT t.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
       WHERE t.id = $1`,
      [id]
    );

    res.json(mapTransaction(rows[0]));
  } catch (err) {
    console.error('PATCH /api/transactions/:id error:', err);
    res.status(500).json({ error: 'Failed to update transaction' });
  }
});

app.delete('/api/transactions/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid transaction id' });

    const delRes = await pool.query('DELETE FROM transactions WHERE id = $1 RETURNING id', [id]);
    if (delRes.rowCount === 0) return res.status(404).json({ error: 'Transaction not found' });

    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/transactions/:id error:', err);
    res.status(500).json({ error: 'Failed to delete transaction' });
  }
});

      app.use((err, _req, res, _next) => {
        console.error('Unhandled API error:', err);
        res.status(500).json({ error: err.message || 'Internal server error' });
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
