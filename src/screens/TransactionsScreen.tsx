import { useEffect, useMemo, useState } from 'react';
import { endOfMonth, endOfWeek, format, startOfMonth, startOfWeek, subMonths } from 'date-fns';
import { Filter, Search, X } from 'lucide-react';
import type {
  Category,
  PaymentMode,
  Transaction,
  TransactionSummary,
  TransactionType,
} from '../types';
import { api } from '../services/api';
import { formatDateGroupLabel, formatINR, PAYMENT_MODES } from '../utils/format';
import { TransactionRow } from '../components/TransactionRow';

type DatePreset = 'this_month' | 'last_month' | 'this_week' | 'all' | 'custom';

interface TransactionsScreenProps {
  categories: Category[];
  refreshKey: number;
  onEditTransaction: (tx: Transaction) => void;
}

export function TransactionsScreen({
  categories,
  refreshKey,
  onEditTransaction,
}: TransactionsScreenProps) {
  const [query, setQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [datePreset, setDatePreset] = useState<DatePreset>('this_month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [typeFilter, setTypeFilter] = useState<TransactionType | ''>('');
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<number[]>([]);
  const [selectedModes, setSelectedModes] = useState<PaymentMode[]>([]);

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [summary, setSummary] = useState<TransactionSummary>({
    totalIncomePaise: 0,
    totalExpensePaise: 0,
    netBalancePaise: 0,
    count: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const dateRange = useMemo(() => {
    const now = new Date();
    if (datePreset === 'this_month') {
      return {
        startDate: format(startOfMonth(now), 'yyyy-MM-dd'),
        endDate: format(endOfMonth(now), 'yyyy-MM-dd'),
      };
    }
    if (datePreset === 'last_month') {
      const last = subMonths(now, 1);
      return {
        startDate: format(startOfMonth(last), 'yyyy-MM-dd'),
        endDate: format(endOfMonth(last), 'yyyy-MM-dd'),
      };
    }
    if (datePreset === 'this_week') {
      return {
        startDate: format(startOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd'),
        endDate: format(endOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd'),
      };
    }
    if (datePreset === 'custom') {
      return {
        startDate: customStart || undefined,
        endDate: customEnd || undefined,
      };
    }
    return { startDate: undefined, endDate: undefined };
  }, [datePreset, customStart, customEnd]);

  const isInvalidCustomRange =
    datePreset === 'custom' && Boolean(customStart && customEnd && customStart > customEnd);

  useEffect(() => {
    if (isInvalidCustomRange) {
      setTransactions([]);
      setSummary({ totalIncomePaise: 0, totalExpensePaise: 0, netBalancePaise: 0, count: 0 });
      setLoading(false);
      setError('Start date cannot be after end date.');
      return;
    }

    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      setError('');
      api
        .getTransactions({
          startDate: dateRange.startDate,
          endDate: dateRange.endDate,
          type: typeFilter || undefined,
          categoryIds: selectedCategoryIds,
          paymentModes: selectedModes,
          q: query,
        })
        .then((res) => {
          if (!active) return;
          setTransactions(res.transactions);
          setSummary(res.summary);
        })
        .catch((err) => {
          if (!active) return;
          setError(err instanceof Error ? err.message : 'Failed to load transactions');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [dateRange, isInvalidCustomRange, typeFilter, selectedCategoryIds, selectedModes, query, refreshKey]);

  const grouped = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const tx of transactions) {
      const list = map.get(tx.date) ?? [];
      list.push(tx);
      map.set(tx.date, list);
    }
    return Array.from(map.entries());
  }, [transactions]);

  const activeFilterCount =
    (datePreset !== 'this_month' ? 1 : 0) +
    (typeFilter ? 1 : 0) +
    selectedCategoryIds.length +
    selectedModes.length;

  function clearFilters() {
    setDatePreset('this_month');
    setCustomStart('');
    setCustomEnd('');
    setTypeFilter('');
    setSelectedCategoryIds([]);
    setSelectedModes([]);
    setQuery('');
  }

  function toggleCategory(id: number) {
    setSelectedCategoryIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleMode(mode: PaymentMode) {
    setSelectedModes((prev) =>
      prev.includes(mode) ? prev.filter((x) => x !== mode) : [...prev, mode]
    );
  }

  return (
    <div className="page-content">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Transactions</h1>
        <button
          type="button"
          className={`chip ${showFilters || activeFilterCount > 0 ? 'active' : ''}`}
          onClick={() => setShowFilters((s) => !s)}
        >
          <Filter size={14} />
          <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
        </button>
      </div>

      {/* Search Bar */}
      <div style={{ position: 'relative' }}>
        <Search
          size={16}
          style={{
            position: 'absolute',
            left: 13,
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--text-muted)',
          }}
        />
        <input
          type="text"
          className="input-field"
          style={{ paddingLeft: 38, paddingRight: 36, background: 'var(--surface)' }}
          placeholder="Search note, category, or amount..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            style={{
              position: 'absolute',
              right: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              border: 'none',
              background: 'transparent',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              display: 'flex',
            }}
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Filter Drawer */}
      {showFilters && (
        <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
              Date Range
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {(
                [
                  ['this_month', 'This Month'],
                  ['last_month', 'Last Month'],
                  ['this_week', 'This Week'],
                  ['all', 'All Time'],
                  ['custom', 'Custom'],
                ] as [DatePreset, string][]
              ).map(([preset, label]) => (
                <button
                  key={preset}
                  type="button"
                  className={`chip ${datePreset === preset ? 'active' : ''}`}
                  onClick={() => setDatePreset(preset)}
                >
                  {label}
                </button>
              ))}
            </div>
            {datePreset === 'custom' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
                <input
                  type="date"
                  className="input-field"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                />
                <input
                  type="date"
                  className="input-field"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                />
              </div>
            )}
          </div>

          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
              Type
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {(
                [
                  ['', 'All'],
                  ['expense', 'Expense'],
                  ['income', 'Income'],
                ] as [TransactionType | '', string][]
              ).map(([t, label]) => (
                <button
                  key={label}
                  type="button"
                  className={`chip ${typeFilter === t ? 'active' : ''}`}
                  onClick={() => setTypeFilter(t)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
              Payment Mode
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {PAYMENT_MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  className={`chip ${selectedModes.includes(m.value) ? 'active' : ''}`}
                  onClick={() => toggleMode(m.value)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
              Categories
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`chip ${selectedCategoryIds.includes(cat.id) ? 'active' : ''}`}
                  onClick={() => toggleCategory(cat.id)}
                >
                  {cat.isArchived ? `${cat.name} (Archived)` : cat.name}
                </button>
              ))}
            </div>
          </div>

          {(activeFilterCount > 0 || query.trim().length > 0) && (
            <button type="button" className="btn btn-secondary" onClick={clearFilters}>
              Clear All Filters
            </button>
          )}
        </div>
      )}

      {/* Summary Strip */}
      <div
        className="card"
        style={{
          padding: '10px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: 12,
          fontWeight: 600,
        }}
      >
        <span style={{ color: 'var(--text-secondary)' }}>{summary.count} entries</span>
        <div style={{ display: 'flex', gap: 12 }}>
          <span style={{ color: 'var(--income)' }}>+{formatINR(summary.totalIncomePaise)}</span>
          <span style={{ color: 'var(--expense)' }}>-{formatINR(summary.totalExpensePaise)}</span>
        </div>
      </div>

      {/* Grouped List */}
      {loading ? (
        <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', fontSize: 14 }}>
          Loading...
        </div>
      ) : error ? (
        <div style={{ padding: 20, textAlign: 'center', color: 'var(--expense)', fontSize: 14 }}>
          {error}
        </div>
      ) : grouped.length === 0 ? (
        <div className="card" style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', fontSize: 14 }}>
          No matching transactions found.
        </div>
      ) : (
        grouped.map(([dateKey, items]) => (
          <div key={dateKey} className="card" style={{ overflow: 'hidden' }}>
            <div
              style={{
                padding: '9px 14px',
                background: 'var(--surface-muted)',
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--text-secondary)',
              }}
            >
              {formatDateGroupLabel(dateKey)}
            </div>
            {items.map((tx) => (
              <TransactionRow key={tx.id} transaction={tx} onClick={onEditTransaction} />
            ))}
          </div>
        ))
      )}
    </div>
  );
}
