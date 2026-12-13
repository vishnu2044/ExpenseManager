import { useEffect, useState } from 'react';
import {
  Coins,
  Pencil,
  PiggyBank,
  Plus,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import type { PaymentMode, SavingsGoal, SavingsGoalKind } from '../types';
import { api } from '../services/api';
import {
  formatINR,
  getCurrentMonthKey,
  getTodayIso,
  paiseToRupeesInput,
  parseRupeesToPaise,
  PAYMENT_MODES,
} from '../utils/format';
import { CardsSkeleton } from '../components/Skeleton';

interface SavingsScreenProps {
  refreshKey: number;
  onChanged: () => void;
}

export function SavingsScreen({ refreshKey, onChanged }: SavingsScreenProps) {
  const [items, setItems] = useState<SavingsGoal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SavingsGoal | null>(null);
  const [kind, setKind] = useState<SavingsGoalKind>('goal');
  const [name, setName] = useState('');
  const [currentInput, setCurrentInput] = useState('');
  const [targetInput, setTargetInput] = useState('');
  const [sipInput, setSipInput] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Quick contribute modal
  const [availableBalancePaise, setAvailableBalancePaise] = useState<number | null>(null);
  const [contribItem, setContribItem] = useState<SavingsGoal | null>(null);
  const [contribInput, setContribInput] = useState('');
  const [contribDeduct, setContribDeduct] = useState(true);
  const [contribMode, setContribMode] = useState<PaymentMode>('upi');
  const [contribBusy, setContribBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([
      api.getSavings(),
      api.getDashboard(getCurrentMonthKey()).catch(() => null),
    ])
      .then(([list, dash]) => {
        if (!active) return;
        setItems(list);
        if (dash) setAvailableBalancePaise(dash.remainingBalancePaise);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load savings & funds');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  function openCreate(defaultKind: SavingsGoalKind = 'goal') {
    setEditing(null);
    setKind(defaultKind);
    setName('');
    setCurrentInput('');
    setTargetInput('');
    setSipInput('');
    setTargetDate('');
    setNote('');
    setFormError('');
    setModalOpen(true);
  }

  function openEdit(item: SavingsGoal) {
    setEditing(item);
    setKind(item.kind);
    setName(item.name);
    setCurrentInput(item.currentAmountPaise > 0 ? paiseToRupeesInput(item.currentAmountPaise) : '0');
    setTargetInput(item.targetAmountPaise ? paiseToRupeesInput(item.targetAmountPaise) : '');
    setSipInput(item.monthlySipPaise ? paiseToRupeesInput(item.monthlySipPaise) : '');
    setTargetDate(item.targetDate ?? '');
    setNote(item.note);
    setFormError('');
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setFormError('Name must be at least 2 characters.');
      return;
    }

    let currentAmountPaise = 0;
    if (currentInput.trim() && currentInput.trim() !== '0') {
      const parsed = parseRupeesToPaise(currentInput);
      if (!parsed) {
        setFormError('Enter a valid current amount (0 or greater).');
        return;
      }
      currentAmountPaise = parsed;
    }

    let targetAmountPaise: number | null = null;
    if (targetInput.trim()) {
      const parsed = parseRupeesToPaise(targetInput);
      if (!parsed) {
        setFormError('Target amount must be greater than ₹0.');
        return;
      }
      targetAmountPaise = parsed;
    }

    let monthlySipPaise: number | null = null;
    if (kind === 'mutual_fund' && sipInput.trim()) {
      const parsed = parseRupeesToPaise(sipInput);
      if (!parsed) {
        setFormError('Monthly SIP amount must be greater than ₹0.');
        return;
      }
      monthlySipPaise = parsed;
    }

    setSaving(true);
    try {
      const payload = {
        name: trimmedName,
        kind,
        currentAmountPaise,
        targetAmountPaise,
        monthlySipPaise,
        targetDate: targetDate || null,
        note: note.trim(),
      };
      if (editing) {
        await api.updateSavings(editing.id, payload);
      } else {
        await api.createSavings(payload);
      }
      setModalOpen(false);
      onChanged();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  }

  async function handleContribute(e: React.FormEvent) {
    e.preventDefault();
    if (!contribItem) return;
    const addPaise = parseRupeesToPaise(contribInput);
    if (!addPaise) return;
    setContribBusy(true);
    try {
      await api.contributeSavings(contribItem.id, {
        amountPaise: addPaise,
        deductFromBalance: contribDeduct,
        paymentMode: contribMode,
        date: getTodayIso(),
      });
      setContribItem(null);
      setContribInput('');
      onChanged();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to add money');
    } finally {
      setContribBusy(false);
    }
  }

  async function handleDelete(item: SavingsGoal) {
    try {
      await api.deleteSavings(item.id);
      onChanged();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete');
    }
  }

  const goals = items.filter((i) => i.kind === 'goal');
  const mutualFunds = items.filter((i) => i.kind === 'mutual_fund');
  const totalSavedPaise = items.reduce((s, i) => s + i.currentAmountPaise, 0);
  const totalMonthlySipPaise = mutualFunds.reduce((s, i) => s + (i.monthlySipPaise ?? 0), 0);

  return (
    <div className="page-content">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
            Goals & Investments
          </div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Savings & Mutual Funds</h1>
        </div>
        <button type="button" className="btn btn-primary" style={{ padding: '9px 14px' }} onClick={() => openCreate('goal')}>
          <Plus size={16} /> Add
        </button>
      </div>

      {/* Summary Hero Card */}
      <div
        className="card"
        style={{
          padding: 16,
          background: 'linear-gradient(135deg, #059669 0%, #0284c7 100%)',
          color: '#ffffff',
          border: 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, opacity: 0.9, fontWeight: 600 }}>
          <PiggyBank size={15} />
          <span>Total Saved & Invested</span>
        </div>
        <div style={{ fontSize: 30, fontWeight: 800, marginTop: 6 }}>
          {formatINR(totalSavedPaise)}
        </div>
        <div style={{ fontSize: 12, opacity: 0.92, marginTop: 8 }}>
          Monthly Mutual Fund SIPs: <strong>{formatINR(totalMonthlySipPaise)}</strong> / month
        </div>
      </div>

      {loading ? (
        <CardsSkeleton count={3} />
      ) : error ? (
        <div style={{ padding: 20, textAlign: 'center', color: 'var(--expense)', fontSize: 14 }}>
          {error}
        </div>
      ) : items.length === 0 ? (
        <div className="card" style={{ padding: '28px 18px', textAlign: 'center' }}>
          <div style={{ fontSize: 15, fontWeight: 700 }}>No savings goals or mutual funds yet</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4, marginBottom: 14 }}>
            Create a Tour Fund, Emergency Fund, or Mutual Fund SIP to track progress and allocate money directly when logging transactions.
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" onClick={() => openCreate('goal')}>
              <PiggyBank size={15} /> Add Savings Goal
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => openCreate('mutual_fund')}>
              <TrendingUp size={15} /> Add Mutual Fund
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Savings Goals */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-secondary)' }}>
              Savings Goals ({goals.length})
            </span>
            <button type="button" className="chip" style={{ padding: '4px 10px', fontSize: 11 }} onClick={() => openCreate('goal')}>
              + Goal
            </button>
          </div>

          {goals.map((item) => (
            <div key={item.id} className="card" style={{ padding: 14 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>{item.name}</div>
                  {item.targetDate && (
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                      Target date: {item.targetDate}
                    </div>
                  )}
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--income)' }}>
                    {formatINR(item.currentAmountPaise)}
                  </div>
                  {item.targetAmountPaise && (
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      of {formatINR(item.targetAmountPaise)}
                    </div>
                  )}
                </div>
              </div>

              {item.targetAmountPaise && (
                <div style={{ marginTop: 10 }}>
                  <div style={{ height: 7, borderRadius: 999, background: 'var(--surface-muted)', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${item.progressPct}%`,
                        height: '100%',
                        borderRadius: 999,
                        background: 'var(--income)',
                      }}
                    />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                    <span>{item.progressPct}% saved</span>
                    <span>Need {formatINR(item.remainingPaise)}</span>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 10 }}>
                <button
                  type="button"
                  className="chip active"
                  style={{ padding: '5px 10px', fontSize: 11 }}
                  onClick={() => {
                    setContribItem(item);
                    setContribInput('');
                  }}
                >
                  <Coins size={12} /> + Add Money
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(item)}
                  aria-label={`Edit ${item.name}`}
                  style={{
                    border: 'none',
                    background: 'var(--surface-muted)',
                    width: 30,
                    height: 30,
                    borderRadius: 8,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(item)}
                  aria-label={`Delete ${item.name}`}
                  style={{
                    border: 'none',
                    background: 'var(--expense-soft)',
                    color: 'var(--expense)',
                    width: 30,
                    height: 30,
                    borderRadius: 8,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}

          {/* Mutual Funds & SIPs */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-secondary)' }}>
              Mutual Funds & SIPs ({mutualFunds.length})
            </span>
            <button type="button" className="chip" style={{ padding: '4px 10px', fontSize: 11 }} onClick={() => openCreate('mutual_fund')}>
              + Mutual Fund
            </button>
          </div>

          {mutualFunds.map((item) => (
            <div key={item.id} className="card" style={{ padding: 14 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <TrendingUp size={15} color="var(--violet)" />
                    <span style={{ fontSize: 15, fontWeight: 700 }}>{item.name}</span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                    Monthly SIP:{' '}
                    <strong style={{ color: 'var(--violet)' }}>
                      {item.monthlySipPaise ? formatINR(item.monthlySipPaise) : 'Not set'}
                    </strong>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Invested</div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--violet)' }}>
                    {formatINR(item.currentAmountPaise)}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 10 }}>
                <button
                  type="button"
                  className="chip active"
                  style={{ padding: '5px 10px', fontSize: 11 }}
                  onClick={() => {
                    setContribItem(item);
                    setContribInput(item.monthlySipPaise ? paiseToRupeesInput(item.monthlySipPaise) : '');
                  }}
                >
                  <Plus size={12} /> Add SIP / Invest
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(item)}
                  aria-label={`Edit ${item.name}`}
                  style={{
                    border: 'none',
                    background: 'var(--surface-muted)',
                    width: 30,
                    height: 30,
                    borderRadius: 8,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(item)}
                  aria-label={`Delete ${item.name}`}
                  style={{
                    border: 'none',
                    background: 'var(--expense-soft)',
                    color: 'var(--expense)',
                    width: 30,
                    height: 30,
                    borderRadius: 8,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="sheet-backdrop" onClick={() => setModalOpen(false)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
                {editing ? 'Edit Fund / Goal' : 'New Savings or Mutual Fund'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 999,
                  border: 'none',
                  background: 'var(--surface-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={16} />
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 6,
                padding: 4,
                background: 'var(--surface-muted)',
                borderRadius: 12,
                marginBottom: 12,
              }}
            >
              {([
                ['goal', 'Savings Goal'],
                ['mutual_fund', 'Mutual Fund'],
              ] as [SavingsGoalKind, string][]).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKind(k)}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 9,
                    border: 'none',
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: kind === k ? 'var(--surface)' : 'transparent',
                    color: kind === k ? 'var(--primary)' : 'var(--text-secondary)',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                type="text"
                className="input-field"
                placeholder={kind === 'mutual_fund' ? 'Fund name (e.g. Nifty 50 Index Fund)' : 'Goal name (e.g. Tour Fund)'}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={50}
              />

              <input
                type="text"
                inputMode="decimal"
                className="input-field"
                placeholder={kind === 'mutual_fund' ? 'Current Invested Amount (₹)' : 'Current Saved Amount (₹)'}
                value={currentInput}
                onChange={(e) => {
                  if (/^\d*\.?\d{0,2}$/.test(e.target.value)) setCurrentInput(e.target.value);
                }}
              />

              {kind === 'mutual_fund' && (
                <input
                  type="text"
                  inputMode="decimal"
                  className="input-field"
                  placeholder="Monthly SIP Amount (₹)"
                  value={sipInput}
                  onChange={(e) => {
                    if (/^\d*\.?\d{0,2}$/.test(e.target.value)) setSipInput(e.target.value);
                  }}
                />
              )}

              <input
                type="text"
                inputMode="decimal"
                className="input-field"
                placeholder={kind === 'mutual_fund' ? 'Target Corpus (optional, ₹)' : 'Target Amount (₹)'}
                value={targetInput}
                onChange={(e) => {
                  if (/^\d*\.?\d{0,2}$/.test(e.target.value)) setTargetInput(e.target.value);
                }}
              />

              {kind === 'goal' && (
                <input
                  type="date"
                  className="input-field"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                />
              )}

              {formError && (
                <div style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--expense-soft)', color: 'var(--expense)', fontSize: 12 }}>
                  {formError}
                </div>
              )}

              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : editing ? 'Update' : 'Create'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Quick Contribute Modal */}
      {contribItem && (
        <div className="sheet-backdrop" onClick={() => setContribItem(null)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
                Add to {contribItem.name}
              </h2>
              {availableBalancePaise !== null && (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: '4px 9px',
                    borderRadius: 999,
                    background: 'var(--sky-soft)',
                    color: '#0369a1',
                  }}
                >
                  Balance: {formatINR(availableBalancePaise)}
                </span>
              )}
            </div>
            <form onSubmit={handleContribute} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                type="text"
                inputMode="decimal"
                className="input-field"
                placeholder="Amount (₹)"
                value={contribInput}
                onChange={(e) => {
                  if (/^\d*\.?\d{0,2}$/.test(e.target.value)) setContribInput(e.target.value);
                }}
                autoFocus
              />

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '9px 12px',
                  borderRadius: 12,
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <span>Deduct from current balance</span>
                <input
                  type="checkbox"
                  checked={contribDeduct}
                  onChange={(e) => setContribDeduct(e.target.checked)}
                  style={{ width: 16, height: 16, accentColor: 'var(--primary)' }}
                />
              </label>

              {contribDeduct && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                  {PAYMENT_MODES.map((m) => (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => setContribMode(m.value)}
                      style={{
                        padding: '7px 4px',
                        borderRadius: 9,
                        border: contribMode === m.value ? '1.5px solid var(--primary)' : '1px solid var(--border)',
                        background: contribMode === m.value ? 'var(--primary-soft)' : 'var(--surface)',
                        color: contribMode === m.value ? 'var(--primary)' : 'var(--text-secondary)',
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {m.shortLabel}
                    </button>
                  ))}
                </div>
              )}

              {contribDeduct &&
                availableBalancePaise !== null &&
                (parseRupeesToPaise(contribInput) ?? 0) > availableBalancePaise && (
                  <div style={{ fontSize: 11, color: 'var(--amber)', fontWeight: 600 }}>
                    Note: This exceeds your current month remaining balance ({formatINR(availableBalancePaise)}).
                  </div>
                )}

              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setContribItem(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={contribBusy}>
                  {contribBusy ? 'Adding...' : 'Add Money'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
