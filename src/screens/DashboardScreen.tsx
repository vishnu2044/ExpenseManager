import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { addMonths, format, parse, subMonths } from 'date-fns';
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, Plus, Wallet } from 'lucide-react';
import type { Transaction, TransactionSummary } from '../types';
import { api } from '../services/api';
import { formatINR, formatMonthLabel, getCurrentMonthKey } from '../utils/format';
import { TransactionRow } from '../components/TransactionRow';

interface DashboardScreenProps {
  refreshKey: number;
  onQuickAdd: () => void;
  onEditTransaction: (tx: Transaction) => void;
}

export function DashboardScreen({
  refreshKey,
  onQuickAdd,
  onEditTransaction,
}: DashboardScreenProps) {
  const [month, setMonth] = useState(getCurrentMonthKey());
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [summary, setSummary] = useState<TransactionSummary>({
    totalIncomePaise: 0,
    totalExpensePaise: 0,
    netBalancePaise: 0,
    count: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    api
      .getTransactions({ month, limit: 8 })
      .then((res) => {
        if (!active) return;
        setTransactions(res.transactions);
        setSummary(res.summary);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load dashboard');
      })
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

  return (
    <div className="page-content">
      {/* Header + Month Switcher */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingTop: 4,
        }}
      >
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
            ExpenseTracker
          </div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Overview</h1>
        </div>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 999,
            padding: '4px 6px',
          }}
        >
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Previous month"
            style={{
              width: 28,
              height: 28,
              borderRadius: 999,
              border: 'none',
              background: 'transparent',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: 'var(--text-secondary)',
            }}
          >
            <ChevronLeft size={16} />
          </button>
          <span style={{ fontSize: 13, fontWeight: 700, padding: '0 4px' }}>
            {formatMonthLabel(month)}
          </span>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Next month"
            style={{
              width: 28,
              height: 28,
              borderRadius: 999,
              border: 'none',
              background: 'transparent',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: 'var(--text-secondary)',
            }}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {/* Summary Card */}
      <div
        className="card"
        style={{
          padding: 18,
          background: 'linear-gradient(135deg, #0f766e 0%, #115e59 100%)',
          color: '#ffffff',
          border: 'none',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            opacity: 0.85,
            fontWeight: 600,
          }}
        >
          <Wallet size={14} />
          <span>Net Balance ({formatMonthLabel(month)})</span>
        </div>
        <div style={{ fontSize: 32, fontWeight: 800, marginTop: 6, letterSpacing: '-0.5px' }}>
          {formatINR(summary.netBalancePaise)}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 10,
            marginTop: 16,
          }}
        >
          <div
            style={{
              background: 'rgba(255, 255, 255, 0.14)',
              borderRadius: 12,
              padding: '10px 12px',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11,
                opacity: 0.9,
                fontWeight: 600,
              }}
            >
              <ArrowDownLeft size={14} />
              <span>Income</span>
            </div>
            <div style={{ fontSize: 17, fontWeight: 700, marginTop: 3 }}>
              {formatINR(summary.totalIncomePaise)}
            </div>
          </div>

          <div
            style={{
              background: 'rgba(255, 255, 255, 0.14)',
              borderRadius: 12,
              padding: '10px 12px',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 11,
                opacity: 0.9,
                fontWeight: 600,
              }}
            >
              <ArrowUpRight size={14} />
              <span>Expenses</span>
            </div>
            <div style={{ fontSize: 17, fontWeight: 700, marginTop: 3 }}>
              {formatINR(summary.totalExpensePaise)}
            </div>
          </div>
        </div>
      </div>

      {/* Recent Transactions */}
      <div className="card" style={{ overflow: 'hidden' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 16px',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <span style={{ fontSize: 15, fontWeight: 700 }}>
            Recent Activity ({summary.count})
          </span>
          <Link
            to="/transactions"
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--primary)',
              textDecoration: 'none',
            }}
          >
            View all
          </Link>
        </div>

        {loading ? (
          <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', fontSize: 14 }}>
            Loading transactions...
          </div>
        ) : error ? (
          <div style={{ padding: 20, textAlign: 'center', color: 'var(--expense)', fontSize: 14 }}>
            {error}
          </div>
        ) : transactions.length === 0 ? (
          <div style={{ padding: '32px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>
              No transactions for {formatMonthLabel(month)}
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4, marginBottom: 14 }}>
              Log your daily expenses or income in seconds.
            </div>
            <button type="button" className="btn btn-primary" onClick={onQuickAdd}>
              <Plus size={16} /> Add First Entry
            </button>
          </div>
        ) : (
          <div>
            {transactions.map((tx) => (
              <TransactionRow key={tx.id} transaction={tx} onClick={onEditTransaction} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
