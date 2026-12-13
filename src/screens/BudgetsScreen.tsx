import { useEffect, useState } from 'react';
import { addMonths, format, parse, subMonths } from 'date-fns';
import { ChevronLeft, ChevronRight, Copy, Pencil, Trash2, X } from 'lucide-react';
import type { CategoryBudgetItem } from '../types';
import { api } from '../services/api';
import {
  formatINR,
  formatMonthLabel,
  getCurrentMonthKey,
  paiseToRupeesInput,
  parseRupeesToPaise,
} from '../utils/format';
import { CategoryIcon } from '../utils/icons';
import { CardsSkeleton } from '../components/Skeleton';

interface BudgetsScreenProps {
  refreshKey: number;
  onChanged: () => void;
}

export function BudgetsScreen({ refreshKey, onChanged }: BudgetsScreenProps) {
  const [month, setMonth] = useState(getCurrentMonthKey());
  const [budgets, setBudgets] = useState<CategoryBudgetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [copyBusy, setCopyBusy] = useState(false);
  const [copyMsg, setCopyMsg] = useState('');

  const [editing, setEditing] = useState<CategoryBudgetItem | null>(null);
  const [limitInput, setLimitInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setCopyMsg('');
    api
      .getBudgets(month)
      .then((res) => {
        if (active) setBudgets(res.budgets);
      })
      .catch((err) => console.error('Failed to load budgets:', err))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [month, refreshKey]);

  function shiftMonth(delta: number) {
    const parsed = parse(month, 'yyyy-MM', new Date());
    const next = delta > 0 ? addMonths(parsed, 1) : subMonths(parsed, 1);
    setMonth(format(next, 'yyyy-MM'));
  }

  async function handleCopyPrevious() {
    setCopyBusy(true);
    setCopyMsg('');
    try {
      const res = await api.copyPreviousBudgets(month);
      setCopyMsg(
        res.copiedCount > 0
          ? `Copied ${res.copiedCount} budget${res.copiedCount > 1 ? 's' : ''} from last month.`
          : 'No new budgets to copy from last month.'
      );
      onChanged();
    } catch (err) {
      setCopyMsg(err instanceof Error ? err.message : 'Failed to copy budgets');
    } finally {
      setCopyBusy(false);
    }
  }

  function openEdit(item: CategoryBudgetItem) {
    setEditing(item);
    setLimitInput(item.limitPaise ? paiseToRupeesInput(item.limitPaise) : '');
    setFormError('');
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const limitPaise = parseRupeesToPaise(limitInput);
    if (!limitPaise) {
      setFormError('Enter a valid monthly cap greater than ₹0.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await api.saveBudget({ categoryId: editing.categoryId, month, limitPaise });
      setEditing(null);
      onChanged();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save budget');
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveBudget(item: CategoryBudgetItem) {
    if (!item.budgetId) return;
    try {
      await api.deleteBudget(item.budgetId);
      onChanged();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to remove budget');
    }
  }

  const totalCapPaise = budgets.reduce((s, b) => s + (b.limitPaise ?? 0), 0);
  const totalBudgetedSpentPaise = budgets
    .filter((b) => b.limitPaise !== null)
    .reduce((s, b) => s + b.spentPaise, 0);

  return (
    <div className="page-content">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
            Spending Caps & Alerts
          </div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Category Budgets</h1>
        </div>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 2,
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 999,
            padding: '3px 5px',
          }}
        >
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Previous month"
            style={{
              width: 26,
              height: 26,
              borderRadius: 999,
              border: 'none',
              background: 'transparent',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <ChevronLeft size={15} />
          </button>
          <span style={{ fontSize: 12, fontWeight: 700, padding: '0 4px' }}>
            {formatMonthLabel(month).replace(/(\w+)\s(\d+)/, (_, m, y) => `${m.slice(0, 3)} ${y}`)}
          </span>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Next month"
            style={{
              width: 26,
              height: 26,
              borderRadius: 999,
              border: 'none',
              background: 'transparent',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </div>

      {/* Summary + Copy Shortcut */}
      <div
        className="card"
        style={{
          padding: 14,
          background: 'linear-gradient(135deg, #0f766e 0%, #0284c7 100%)',
          color: '#ffffff',
          border: 'none',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <div style={{ fontSize: 11, opacity: 0.9, fontWeight: 600 }}>Total Category Caps</div>
            <div style={{ fontSize: 24, fontWeight: 800, marginTop: 2 }}>{formatINR(totalCapPaise)}</div>
            <div style={{ fontSize: 11, opacity: 0.9, marginTop: 2 }}>
              Spent in budgeted categories: {formatINR(totalBudgetedSpentPaise)}
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopyPrevious}
            disabled={copyBusy}
            style={{
              border: 'none',
              borderRadius: 999,
              background: 'rgba(255,255,255,0.2)',
              color: '#ffffff',
              padding: '7px 11px',
              fontSize: 11,
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              cursor: 'pointer',
            }}
          >
            <Copy size={12} />
            {copyBusy ? 'Copying...' : 'Copy Last Month'}
          </button>
        </div>
      </div>

      {copyMsg && (
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--primary)', padding: '0 4px' }}>
          {copyMsg}
        </div>
      )}

      {loading ? (
        <CardsSkeleton count={4} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {budgets.map((item) => {
            const barColor =
              item.status === 'over'
                ? 'var(--expense)'
                : item.status === 'warning'
                  ? 'var(--amber)'
                  : 'var(--income)';

            return (
              <div key={item.categoryId} className="card" style={{ padding: 13 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      background: `${item.categoryColor}1A`,
                      color: item.categoryColor,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <CategoryIcon name={item.categoryIcon} size={16} />
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{item.categoryName}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      Spent {formatINR(item.spentPaise)}
                      {item.limitPaise ? ` of ${formatINR(item.limitPaise)} (${item.pct}%)` : ' · No cap set'}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <button
                      type="button"
                      className="chip"
                      style={{ padding: '4px 9px', fontSize: 11 }}
                      onClick={() => openEdit(item)}
                    >
                      <Pencil size={11} />
                      {item.limitPaise ? 'Edit' : 'Set Cap'}
                    </button>
                    {item.budgetId && (
                      <button
                        type="button"
                        onClick={() => handleRemoveBudget(item)}
                        aria-label={`Remove ${item.categoryName} budget`}
                        style={{
                          border: 'none',
                          background: 'var(--expense-soft)',
                          color: 'var(--expense)',
                          width: 28,
                          height: 28,
                          borderRadius: 8,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>

                {item.limitPaise && (
                  <div
                    style={{
                      marginTop: 9,
                      height: 7,
                      borderRadius: 999,
                      background: 'var(--surface-muted)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.min(100, item.pct)}%`,
                        height: '100%',
                        borderRadius: 999,
                        background: barColor,
                        transition: 'width 0.3s ease',
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <div className="sheet-backdrop" onClick={() => setEditing(null)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
                {editing.categoryName} Monthly Cap
              </h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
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
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                type="text"
                inputMode="decimal"
                className="input-field"
                placeholder="Monthly limit (₹)"
                value={limitInput}
                onChange={(e) => {
                  if (/^\d*\.?\d{0,2}$/.test(e.target.value)) setLimitInput(e.target.value);
                }}
                autoFocus
              />
              {formError && <div className="field-error">{formError}</div>}
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save Budget'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
