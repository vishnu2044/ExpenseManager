import { useEffect, useMemo, useRef, useState } from 'react';
import { format, subDays } from 'date-fns';
import { Plus, Sparkles, Trash2, X } from 'lucide-react';
import type { Category, PaymentMode, SavingsGoal, Transaction, TransactionType } from '../types';
import { api } from '../services/api';
import {
  formatINR,
  getTodayIso,
  paiseToRupeesInput,
  parseRupeesToPaise,
  PAYMENT_MODES,
} from '../utils/format';
import { sendAppNotification } from '../utils/notifications';
import { CATEGORY_COLOR_OPTIONS, CategoryIcon } from '../utils/icons';
import { useLanguage } from '../i18n';

const LAST_PAYMENT_MODE_KEY = 'expense_tracker_last_payment_mode';

const LOCAL_KEYWORD_MAP: { keywords: string[]; category: string; type: TransactionType }[] = [
  { keywords: ['fuel', 'petrol', 'diesel', 'cng', 'ev charge'], category: 'Fuel', type: 'expense' },
  { keywords: ['coffee', 'tea', 'cafe', 'starbucks', 'chai'], category: 'Coffee', type: 'expense' },
  { keywords: ['dog', 'cat', 'pet', 'vet', 'petfood'], category: 'Pets', type: 'expense' },
  { keywords: ['subscription', 'netflix', 'spotify', 'prime', 'hotstar', 'youtube'], category: 'Subscriptions', type: 'expense' },
  { keywords: ['book', 'kindle', 'novel', 'course', 'udemy'], category: 'Books', type: 'expense' },
  { keywords: ['gym', 'fitness', 'yoga', 'protein'], category: 'Fitness', type: 'expense' },
  { keywords: ['lunch', 'dinner', 'breakfast', 'pizza', 'burger', 'swiggy', 'zomato', 'food', 'snack', 'restaurant', 'biryani'], category: 'Food', type: 'expense' },
  { keywords: ['grocery', 'groceries', 'milk', 'vegetables', 'veggies', 'fruits', 'blinkit', 'zepto', 'bigbasket', 'supermarket', 'mart'], category: 'Groceries', type: 'expense' },
  { keywords: ['electricity', 'water', 'wifi', 'broadband', 'recharge', 'bill', 'rent', 'internet', 'dth', 'mobile'], category: 'Bills', type: 'expense' },
  { keywords: ['dress', 'shirt', 'jeans', 'shoes', 'clothes', 'clothing', 'amazon', 'flipkart', 'myntra', 'shopping', 'mall'], category: 'Shopping', type: 'expense' },
  { keywords: ['uber', 'ola', 'auto', 'metro', 'bus', 'train', 'flight', 'cab', 'taxi', 'travel', 'ticket'], category: 'Travel', type: 'expense' },
  { keywords: ['doctor', 'medicine', 'pharmacy', 'hospital', 'clinic', 'gym', 'health', 'medical'], category: 'Health', type: 'expense' },
  { keywords: ['movie', 'netflix', 'spotify', 'cinema', 'game', 'concert', 'entertainment'], category: 'Entertainment', type: 'expense' },
  { keywords: ['salary', 'payroll', 'bonus', 'stipend'], category: 'Salary', type: 'income' },
  { keywords: ['freelance', 'client', 'consulting', 'project'], category: 'Freelance', type: 'income' },
  { keywords: ['dividend', 'interest', 'mutual fund', 'stock', 'sip', 'investment'], category: 'Investment', type: 'income' },
  { keywords: ['gift', 'cashback', 'reward'], category: 'Gift', type: 'income' },
];

function localCategorizeFallback(
  note: string,
  type: TransactionType,
  activeCategories: Category[]
): { matchedCategory: string | null; suggestedNewCategory: string | null } {
  const lower = note.toLowerCase();
  for (const rule of LOCAL_KEYWORD_MAP) {
    if (rule.type !== type) continue;
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      const existing = activeCategories.find(
        (c) => c.name.toLowerCase() === rule.category.toLowerCase()
      );
      if (existing) {
        return { matchedCategory: existing.name, suggestedNewCategory: null };
      }
      return { matchedCategory: null, suggestedNewCategory: rule.category };
    }
  }
  return { matchedCategory: null, suggestedNewCategory: null };
}

interface QuickAddSheetProps {
  open: boolean;
  categories: Category[];
  savingsGoals?: SavingsGoal[];
  initialAmount?: string;
  editingTransaction: Transaction | null;
  onClose: () => void;
  onSaved: () => void;
  onManageCategories: () => void;
}

export function QuickAddSheet({
  open,
  categories,
  savingsGoals = [],
  initialAmount = '',
  editingTransaction,
  onClose,
  onSaved,
  onManageCategories,
}: QuickAddSheetProps) {
  const { t } = useLanguage();
  const amountInputRef = useRef<HTMLInputElement>(null);

  const [type, setType] = useState<TransactionType>('expense');
  const [amountInput, setAmountInput] = useState('');
  const [date, setDate] = useState(getTodayIso());
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('upi');
  const [note, setNote] = useState('');
  const [savingsGoalId, setSavingsGoalId] = useState<number | ''>('');
  const [submitting, setSubmitting] = useState(false);

  // AI auto-categorization state
  const [localCreatedCategories, setLocalCreatedCategories] = useState<Category[]>([]);
  const [manualCategoryPicked, setManualCategoryPicked] = useState(false);
  const [aiCategorizing, setAiCategorizing] = useState(false);
  const [aiMatchedLabel, setAiMatchedLabel] = useState<string | null>(null);
  const [suggestedNewCategory, setSuggestedNewCategory] = useState<string | null>(null);
  const [dismissedSuggestion, setDismissedSuggestion] = useState<string | null>(null);
  const [addingSuggested, setAddingSuggested] = useState(false);

  const [errors, setErrors] = useState<{
    amount?: string;
    date?: string;
    category?: string;
    form?: string;
  }>({});

  const mergedCategories = useMemo(() => {
    const ids = new Set(categories.map((c) => c.id));
    return [...categories, ...localCreatedCategories.filter((c) => !ids.has(c.id))];
  }, [categories, localCreatedCategories]);

  const filteredCategories = useMemo(
    () =>
      mergedCategories.filter(
        (c) =>
          c.type === type &&
          (!c.isArchived || (editingTransaction !== null && c.id === editingTransaction.categoryId))
      ),
    [mergedCategories, type, editingTransaction]
  );

  useEffect(() => {
    if (!open) return;
    setErrors({});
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
      setAmountInput(initialAmount || '');
      setDate(getTodayIso());
      setPaymentMode(
        savedMode && PAYMENT_MODES.some((m) => m.value === savedMode) ? savedMode : 'upi'
      );
      setNote('');
      setCategoryId(null);
    }
    setLocalCreatedCategories([]);
    setSavingsGoalId('');
    setManualCategoryPicked(false);
    setAiCategorizing(false);
    setAiMatchedLabel(null);
    setSuggestedNewCategory(null);
    setDismissedSuggestion(null);
    setTimeout(() => amountInputRef.current?.focus(), 80);
  }, [open, editingTransaction]);

  // AI auto-categorization when amount & note are entered
  useEffect(() => {
    if (!open || editingTransaction) return;
    if (localStorage.getItem('expense_tracker_ai_autocat') === 'false') return;
    const trimmedNote = note.trim();
    const amountPaise = parseRupeesToPaise(amountInput);
    if (!amountPaise || trimmedNote.length < 2) {
      setAiMatchedLabel(null);
      setSuggestedNewCategory(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setAiCategorizing(true);
      try {
        const preferredProvider =
          localStorage.getItem('expense_tracker_ai_provider') === 'groq' ? 'groq' : 'gemini';
        const res = await api.categorizeExpense({
          amountRupees: amountPaise / 100,
          note: trimmedNote,
          type,
          provider: preferredProvider,
        });
        if (cancelled) return;

        if (res.matchedCategory) {
          const match = filteredCategories.find(
            (c) => c.name.toLowerCase() === res.matchedCategory!.toLowerCase()
          );
          if (match && !manualCategoryPicked) {
            setCategoryId(match.id);
            const providerLabel = res.provider === 'groq' ? 'Groq' : 'AI';
            setAiMatchedLabel(`${providerLabel} matched: ${match.name}`);
          }
          setSuggestedNewCategory(null);
        } else if (res.suggestedNewCategory) {
          setAiMatchedLabel(null);
          if (dismissedSuggestion?.toLowerCase() !== res.suggestedNewCategory.toLowerCase()) {
            setSuggestedNewCategory(res.suggestedNewCategory);
          }
        }
      } catch {
        if (cancelled) return;
        const fallback = localCategorizeFallback(trimmedNote, type, filteredCategories);
        if (fallback.matchedCategory) {
          const match = filteredCategories.find(
            (c) => c.name.toLowerCase() === fallback.matchedCategory!.toLowerCase()
          );
          if (match && !manualCategoryPicked) {
            setCategoryId(match.id);
            setAiMatchedLabel(`Auto-matched: ${match.name}`);
          }
          setSuggestedNewCategory(null);
        } else if (fallback.suggestedNewCategory) {
          setAiMatchedLabel(null);
          if (dismissedSuggestion?.toLowerCase() !== fallback.suggestedNewCategory.toLowerCase()) {
            setSuggestedNewCategory(fallback.suggestedNewCategory);
          }
        }
      } finally {
        if (!cancelled) setAiCategorizing(false);
      }
    }, 550);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    open,
    editingTransaction,
    amountInput,
    note,
    type,
    filteredCategories,
    manualCategoryPicked,
    dismissedSuggestion,
  ]);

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

  async function handleAddSuggestedCategory() {
    if (!suggestedNewCategory || addingSuggested) return;
    setAddingSuggested(true);
    try {
      const color =
        CATEGORY_COLOR_OPTIONS[filteredCategories.length % CATEGORY_COLOR_OPTIONS.length];
      const created = await api.createCategory({
        name: suggestedNewCategory,
        type,
        icon: 'circle-dot',
        color,
      });
      setLocalCreatedCategories((prev) => [...prev, created]);
      setCategoryId(created.id);
      setManualCategoryPicked(true);
      setSuggestedNewCategory(null);
      setAiMatchedLabel(`Created & selected: ${created.name}`);
      onSaved();
    } catch (err) {
      setErrors({
        form: err instanceof Error ? err.message : 'Failed to create suggested category',
      });
    } finally {
      setAddingSuggested(false);
    }
  }

  async function handleSave(addAnother = false) {
    const nextErrors: typeof errors = {};
    const amountPaise = parseRupeesToPaise(amountInput);
    if (!amountPaise) {
      nextErrors.amount = 'Enter a valid amount greater than ₹0.';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      nextErrors.date = 'Please select a valid date.';
    }
    if (!categoryId) {
      nextErrors.category = 'Please select a category.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      if (nextErrors.amount) amountInputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setErrors({});
    try {
      localStorage.setItem(LAST_PAYMENT_MODE_KEY, paymentMode);

      if (editingTransaction) {
        await api.updateTransaction(editingTransaction.id, {
          type,
          amountPaise: amountPaise!,
          date,
          categoryId: categoryId!,
          paymentMode,
          note,
        });
        onSaved();
        onClose();
      } else {
        await api.createTransaction({
          type,
          amountPaise: amountPaise!,
          date,
          categoryId: categoryId!,
          paymentMode,
          note,
          savingsGoalId: savingsGoalId ? Number(savingsGoalId) : null,
        });

        // 80% & 100% Budget Threshold Sound Alerts (non-blocking)
        if (type === 'expense') {
          const txMonth = date.slice(0, 7);
          const catIdSnapshot = categoryId!;
          void Promise.all([
            api.getBudgets(txMonth).catch(() => null),
            api.getDashboard(txMonth).catch(() => null),
          ]).then(([bRes, dash]) => {
            const matchedBudget = bRes?.budgets.find((b) => b.categoryId === catIdSnapshot);
            if (matchedBudget && matchedBudget.limitPaise && matchedBudget.pct >= 80) {
              const tier = matchedBudget.pct >= 100 ? 100 : 80;
              const key = `expense_tracker_budget_alert_${catIdSnapshot}_${txMonth}_${tier}`;
              if (!localStorage.getItem(key)) {
                localStorage.setItem(key, '1');
                void sendAppNotification({
                  id: 3000 + catIdSnapshot,
                  title:
                    tier === 100
                      ? `${matchedBudget.categoryName} Budget Reached!`
                      : `${matchedBudget.categoryName} at ${matchedBudget.pct}%`,
                  body: `Spent ${formatINR(matchedBudget.spentPaise)} of ${formatINR(matchedBudget.limitPaise)} this month.`,
                });
              }
            }
            if (dash && dash.safeBasePaise > 0) {
              const overallPct = Math.round((dash.totalExpensePaise / dash.safeBasePaise) * 100);
              if (overallPct >= 80) {
                const tier = overallPct >= 100 ? 100 : 80;
                const key = `expense_tracker_overall_alert_${txMonth}_${tier}`;
                if (!localStorage.getItem(key)) {
                  localStorage.setItem(key, '1');
                  void sendAppNotification({
                    id: 4000 + tier,
                    title:
                      tier === 100
                        ? 'Monthly Safe-to-Spend Exceeded!'
                        : `Monthly Spend at ${overallPct}%`,
                    body: `Spent ${formatINR(dash.totalExpensePaise)} of ${formatINR(dash.safeBasePaise)} limit.`,
                  });
                }
              }
            }
          });
        }

        onSaved();
        if (addAnother) {
          setAmountInput('');
          setNote('');
          setSavingsGoalId('');
          setManualCategoryPicked(false);
          setAiMatchedLabel(null);
          setSuggestedNewCategory(null);
          setDismissedSuggestion(null);
          setTimeout(() => amountInputRef.current?.focus(), 60);
        } else {
          onClose();
        }
      }
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Failed to save transaction' });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!editingTransaction) return;
    setSubmitting(true);
    setErrors({});
    try {
      await api.deleteTransaction(editingTransaction.id);
      onSaved();
      onClose();
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Failed to delete transaction' });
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
            {editingTransaction ? t('editTransaction') : t('quickAdd')}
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
                onClick={() => {
                  setType(t);
                  setManualCategoryPicked(false);
                  setAiMatchedLabel(null);
                  setSuggestedNewCategory(null);
                }}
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
        <div style={{ marginBottom: 14 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 14px',
              background: errors.amount ? '#fffafa' : 'var(--bg)',
              border: `1.5px solid ${errors.amount ? 'var(--expense)' : 'var(--border)'}`,
              borderRadius: 14,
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
                  if (errors.amount) setErrors((prev) => ({ ...prev, amount: undefined }));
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
          {errors.amount && <div className="field-error">{errors.amount}</div>}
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
              onClick={() => {
                setDate(todayIso);
                if (errors.date) setErrors((prev) => ({ ...prev, date: undefined }));
              }}
            >
              Today
            </button>
            <button
              type="button"
              className={`chip ${date === yesterdayIso ? 'active' : ''}`}
              onClick={() => {
                setDate(yesterdayIso);
                if (errors.date) setErrors((prev) => ({ ...prev, date: undefined }));
              }}
            >
              Yesterday
            </button>
            <input
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                if (errors.date) setErrors((prev) => ({ ...prev, date: undefined }));
              }}
              className={`input-field ${errors.date ? 'input-error' : ''}`}
              style={{ width: 'auto', flex: 1, minWidth: 135, padding: '7px 10px' }}
            />
          </div>
          {errors.date && <div className="field-error">{errors.date}</div>}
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
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              Category
              {aiCategorizing && (
                <span style={{ fontSize: 11, color: 'var(--primary)', fontWeight: 500 }}>
                  Detecting...
                </span>
              )}
              {!aiCategorizing && aiMatchedLabel && (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    padding: '2px 7px',
                    borderRadius: 999,
                    background: 'var(--primary-soft)',
                    color: 'var(--primary)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                  }}
                >
                  <Sparkles size={10} /> {aiMatchedLabel}
                </span>
              )}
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
                  onClick={() => {
                    setCategoryId(cat.id);
                    setManualCategoryPicked(true);
                    setAiMatchedLabel(null);
                    if (errors.category) setErrors((prev) => ({ ...prev, category: undefined }));
                  }}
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
          {errors.category && <div className="field-error">{errors.category}</div>}

          {suggestedNewCategory && (
            <div
              style={{
                marginTop: 10,
                padding: '10px 12px',
                borderRadius: 12,
                background: 'var(--primary-soft)',
                border: '1px solid rgba(15, 118, 110, 0.22)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--primary)', fontWeight: 600 }}>
                <Sparkles size={14} />
                <span>
                  Best category for this spend: <strong>{suggestedNewCategory}</strong>
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  onClick={handleAddSuggestedCategory}
                  disabled={addingSuggested}
                  style={{
                    border: 'none',
                    borderRadius: 999,
                    padding: '5px 10px',
                    background: 'var(--primary)',
                    color: '#ffffff',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {addingSuggested ? 'Adding...' : '+ Add & Select'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDismissedSuggestion(suggestedNewCategory);
                    setSuggestedNewCategory(null);
                  }}
                  style={{
                    border: 'none',
                    borderRadius: 999,
                    padding: '5px 9px',
                    background: 'var(--surface)',
                    color: 'var(--text-secondary)',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Note */}
        <div style={{ marginBottom: 14 }}>
          <input
            type="text"
            className="input-field"
            placeholder="Note (optional, e.g., Lunch with team)"
            value={note}
            onFocus={(e) => {
              const el = e.currentTarget;
              setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 180);
            }}
            onChange={(e) => setNote(e.target.value)}
            maxLength={120}
          />
        </div>

        {/* Optional Savings / Mutual Fund Allocation */}
        {!editingTransaction && savingsGoals.length > 0 && (
          <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 5 }}>
              Add to Savings / Mutual Fund (optional)
            </label>
            <select
              className="input-field"
              value={savingsGoalId}
              onChange={(e) => setSavingsGoalId(e.target.value ? Number(e.target.value) : '')}
            >
              <option value="">None (regular transaction)</option>
              {savingsGoals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.kind === 'mutual_fund' ? 'Mutual Fund: ' : 'Goal: '}
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {errors.form && (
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
            {errors.form}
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
