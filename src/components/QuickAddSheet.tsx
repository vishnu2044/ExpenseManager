import { useEffect, useMemo, useRef, useState } from 'react';
import { format, subDays } from 'date-fns';
import { Plus, Trash2, X } from 'lucide-react';
import type { Category, PaymentMode, Transaction, TransactionType } from '../types';
import { api } from '../services/api';
import {
  getTodayIso,
  paiseToRupeesInput,
  parseRupeesToPaise,
  PAYMENT_MODES,
} from '../utils/format';
import { CategoryIcon } from '../utils/icons';

const LAST_PAYMENT_MODE_KEY = 'expense_tracker_last_payment_mode';

interface QuickAddSheetProps {
  open: boolean;
  categories: Category[];
  editingTransaction: Transaction | null;
  onClose: () => void;
  onSaved: () => void;
  onManageCategories: () => void;
}

export function QuickAddSheet({
  open,
  categories,
  editingTransaction,
  onClose,
  onSaved,
  onManageCategories,
}: QuickAddSheetProps) {
  const amountInputRef = useRef<HTMLInputElement>(null);

  const [type, setType] = useState<TransactionType>('expense');
  const [amountInput, setAmountInput] = useState('');
  const [date, setDate] = useState(getTodayIso());
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('upi');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const filteredCategories = useMemo(
    () =>
      categories.filter(
        (c) =>
          c.type === type &&
          (!c.isArchived || (editingTransaction !== null && c.id === editingTransaction.categoryId))
      ),
    [categories, type, editingTransaction]
  );

  useEffect(() => {
    if (!open) return;
    setError('');
    if (editingTransaction) {
      setType(editingTransaction.type);
      setAmountInput(paiseToRupeesInput(editingTransaction.amountPaise));
      setDate(editingTransaction.date);
      setCategoryId(editingTransaction.categoryId);
      setPaymentMode(editingTransaction.paymentMode);
      setNote(editingTransaction.note);
    } else {
      const savedMode = localStorage.getItem(LAST_PAYMENT_MODE_KEY) as PaymentMode | null;
      setType('expense');
      setAmountInput('');
      setDate(getTodayIso());
      setPaymentMode(
        savedMode && PAYMENT_MODES.some((m) => m.value === savedMode) ? savedMode : 'upi'
      );
      setNote('');
      setCategoryId(null);
    }
    setTimeout(() => amountInputRef.current?.focus(), 80);
  }, [open, editingTransaction]);

  // Keep a valid default category selected when switching between income & expense
  useEffect(() => {
    if (!open) return;
    if (filteredCategories.length === 0) {
      setCategoryId(null);
      return;
    }
    if (!categoryId || !filteredCategories.some((c) => c.id === categoryId)) {
      setCategoryId(filteredCategories[0].id);
    }
  }, [open, filteredCategories, categoryId]);

  if (!open) return null;

  const todayIso = getTodayIso();
  const yesterdayIso = format(subDays(new Date(), 1), 'yyyy-MM-dd');

  async function handleSave(addAnother = false) {
    const amountPaise = parseRupeesToPaise(amountInput);
    if (!amountPaise) {
      setError('Enter a valid amount greater than ₹0.');
      amountInputRef.current?.focus();
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Please select a valid date.');
      return;
    }
    if (!categoryId) {
      setError('Please select a category.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      localStorage.setItem(LAST_PAYMENT_MODE_KEY, paymentMode);

      if (editingTransaction) {
        await api.updateTransaction(editingTransaction.id, {
          type,
          amountPaise,
          date,
          categoryId,
          paymentMode,
          note,
        });
        onSaved();
        onClose();
      } else {
        await api.createTransaction({
          type,
          amountPaise,
          date,
          categoryId,
          paymentMode,
          note,
        });
        onSaved();
        if (addAnother) {
          setAmountInput('');
          setNote('');
          setTimeout(() => amountInputRef.current?.focus(), 60);
        } else {
          onClose();
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save transaction');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!editingTransaction) return;
    setSubmitting(true);
    setError('');
    try {
      await api.deleteTransaction(editingTransaction.id);
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete transaction');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 14,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
            {editingTransaction ? 'Edit Transaction' : 'Quick Add'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              width: 34,
              height: 34,
              borderRadius: 999,
              border: 'none',
              background: 'var(--surface-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: 'var(--text-secondary)',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Income / Expense Toggle */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 6,
            padding: 4,
            background: 'var(--surface-muted)',
            borderRadius: 12,
            marginBottom: 14,
          }}
        >
          {(['expense', 'income'] as TransactionType[]).map((t) => {
            const active = type === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                style={{
                  padding: '9px 12px',
                  borderRadius: 9,
                  border: 'none',
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                  background: active ? 'var(--surface)' : 'transparent',
                  color: active
                    ? t === 'income'
                      ? 'var(--income)'
                      : 'var(--expense)'
                    : 'var(--text-secondary)',
                  boxShadow: active ? 'var(--shadow-sm)' : 'none',
                }}
              >
                {t === 'expense' ? 'Expense' : 'Income'}
              </button>
            );
          })}
        </div>

        {/* Amount Input */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 14px',
            background: 'var(--bg)',
            border: '1.5px solid var(--border)',
            borderRadius: 14,
            marginBottom: 14,
          }}
        >
          <span
            style={{
              fontSize: 26,
              fontWeight: 700,
              color: type === 'income' ? 'var(--income)' : 'var(--text)',
            }}
          >
            ₹
          </span>
          <input
            ref={amountInputRef}
            type="text"
            inputMode="decimal"
            placeholder="0"
            value={amountInput}
            onChange={(e) => {
              const val = e.target.value;
              if (/^\d*\.?\d{0,2}$/.test(val)) {
                setAmountInput(val);
              }
            }}
            style={{
              flex: 1,
              border: 'none',
              background: 'transparent',
              fontSize: 30,
              fontWeight: 700,
              color: 'var(--text)',
              outline: 'none',
              width: '100%',
            }}
          />
        </div>

        {/* Date */}
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
            Date
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`chip ${date === todayIso ? 'active' : ''}`}
              onClick={() => setDate(todayIso)}
            >
              Today
            </button>
            <button
              type="button"
              className={`chip ${date === yesterdayIso ? 'active' : ''}`}
              onClick={() => setDate(yesterdayIso)}
            >
              Yesterday
            </button>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="input-field"
              style={{ width: 'auto', flex: 1, minWidth: 135, padding: '7px 10px' }}
            />
          </div>
        </div>

        {/* Payment Mode */}
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
            Payment Mode
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            {PAYMENT_MODES.map((m) => {
              const active = paymentMode === m.value;
              return (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setPaymentMode(m.value)}
                  style={{
                    padding: '8px 6px',
                    borderRadius: 10,
                    border: active ? '1.5px solid var(--primary)' : '1px solid var(--border)',
                    background: active ? 'var(--primary-soft)' : 'var(--surface)',
                    color: active ? 'var(--primary)' : 'var(--text-secondary)',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {m.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* Category Picker */}
        <div style={{ marginBottom: 14 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 6,
            }}
          >
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
              Category
            </span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onManageCategories();
              }}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--primary)',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
              }}
            >
              <Plus size={13} /> Manage
            </button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {filteredCategories.map((cat) => {
              const active = categoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryId(cat.id)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '7px 11px',
                    borderRadius: 999,
                    border: active ? `1.5px solid ${cat.color}` : '1px solid var(--border)',
                    background: active ? `${cat.color}1A` : 'var(--surface)',
                    color: active ? cat.color : 'var(--text-secondary)',
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <CategoryIcon name={cat.icon} size={15} />
                  <span>{cat.isArchived ? `${cat.name} (Archived)` : cat.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Note */}
        <div style={{ marginBottom: 16 }}>
          <input
            type="text"
            className="input-field"
            placeholder="Note (optional, e.g., Lunch with team)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={120}
          />
        </div>

        {error && (
          <div
            style={{
              padding: '9px 12px',
              borderRadius: 10,
              background: 'var(--expense-soft)',
              color: 'var(--expense)',
              fontSize: 13,
              fontWeight: 500,
              marginBottom: 12,
            }}
          >
            {error}
          </div>
        )}

        {/* Action Buttons */}
        <div style={{ display: 'flex', gap: 8 }}>
          {editingTransaction ? (
            <>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleDelete}
                disabled={submitting}
                aria-label="Delete transaction"
              >
                <Trash2 size={17} />
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() => handleSave(false)}
                disabled={submitting}
              >
                {submitting ? 'Saving...' : 'Update Transaction'}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => handleSave(true)}
                disabled={submitting}
              >
                Save & Add
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() => handleSave(false)}
                disabled={submitting}
              >
                {submitting ? 'Saving...' : 'Save'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
