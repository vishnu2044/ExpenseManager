import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { addMonths, format, parse, subMonths } from 'date-fns';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Lock,
  PiggyBank,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { DashboardData, Transaction, UserProfile } from '../types';
import { api } from '../services/api';
import {
  formatCompactINR,
  formatINR,
  formatMonthLabel,
  getCurrentMonthKey,
} from '../utils/format';
import { TransactionRow } from '../components/TransactionRow';
import { DashboardSkeleton } from '../components/Skeleton';
import { HIDE_BALANCES_KEY } from './SettingsScreen';
import { useLanguage } from '../i18n';

interface DashboardScreenProps {
  user: UserProfile;
  refreshKey: number;
  onQuickAdd: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onOpenProfile: () => void;
  onLockApp: () => void;
}

function getDeltaBadge(current: number, previous: number, invertGood = false) {
  if (previous === 0 && current === 0) return null;
  if (previous === 0) {
    return { text: 'New', positive: !invertGood };
  }
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return { text: '0%', positive: true };
  const isUp = pct > 0;
  return {
    text: `${isUp ? '+' : ''}${pct}%`,
    positive: invertGood ? !isUp : isUp,
  };
}

function ComparisonBarChart({ data }: { data: DashboardData }) {
  const prev = data.previousMonth;
  const currLabel = formatMonthLabel(data.month).split(' ')[0].slice(0, 3);
  const prevLabel = formatMonthLabel(prev.month).split(' ')[0].slice(0, 3);

  const groups = [
    { label: 'Income', prevVal: prev.totalIncomePaise, currVal: data.totalIncomePaise, color: '#059669' },
    { label: 'Expenses', prevVal: prev.totalExpensePaise, currVal: data.totalExpensePaise, color: '#dc2626' },
    { label: 'Savings', prevVal: prev.savingsPaise, currVal: data.savingsPaise, color: '#0f766e' },
  ];

  const maxVal = Math.max(
    10000,
    ...groups.flatMap((g) => [g.prevVal, g.currVal])
  );

  const chartHeight = 130;
  const topPad = 20;
  const bottomPad = 24;
  const plotHeight = chartHeight - topPad - bottomPad;
  const svgWidth = 320;
  const groupWidth = svgWidth / groups.length;

  const expenseDiff = data.totalExpensePaise - prev.totalExpensePaise;
  let insight = `Comparing ${currLabel} vs ${prevLabel}`;
  if (prev.totalExpensePaise > 0 || data.totalExpensePaise > 0) {
    if (expenseDiff < 0) {
      insight = `You spent ${formatINR(Math.abs(expenseDiff))} less than ${prevLabel}`;
    } else if (expenseDiff > 0) {
      insight = `You spent ${formatINR(expenseDiff)} more than ${prevLabel}`;
    } else {
      insight = `Spending matches ${prevLabel}`;
    }
  }

  return (
    <div>
      <svg
        viewBox={`0 0 ${svgWidth} ${chartHeight}`}
        style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
        role="img"
        aria-label="Current month vs previous month comparison bar chart"
      >
        {/* Grid lines */}
        {[0, 0.5, 1].map((ratio) => {
          const y = topPad + plotHeight * (1 - ratio);
          return (
            <line
              key={ratio}
              x1={8}
              y1={y}
              x2={svgWidth - 8}
              y2={y}
              stroke="#e2e8f0"
              strokeDasharray={ratio === 0 ? undefined : '3 3'}
              strokeWidth={1}
            />
          );
        })}

        {groups.map((g, idx) => {
          const cx = groupWidth * idx + groupWidth / 2;
          const barW = 20;
          const gap = 6;
          const prevH = Math.max(g.prevVal > 0 ? 4 : 2, (g.prevVal / maxVal) * plotHeight);
          const currH = Math.max(g.currVal > 0 ? 4 : 2, (g.currVal / maxVal) * plotHeight);
          const prevY = topPad + plotHeight - prevH;
          const currY = topPad + plotHeight - currH;

          return (
            <g key={g.label}>
              {/* Previous Month Bar */}
              <rect
                x={cx - barW - gap / 2}
                y={prevY}
                width={barW}
                height={prevH}
                rx={5}
                fill="#cbd5e1"
              />
              {g.prevVal > 0 && (
                <text
                  x={cx - barW / 2 - gap / 2}
                  y={prevY - 4}
                  textAnchor="middle"
                  fontSize={9}
                  fontWeight={600}
                  fill="#64748b"
                >
                  {formatCompactINR(g.prevVal)}
                </text>
              )}

              {/* Current Month Bar */}
              <rect
                x={cx + gap / 2}
                y={currY}
                width={barW}
                height={currH}
                rx={5}
                fill={g.color}
              />
              {g.currVal > 0 && (
                <text
                  x={cx + barW / 2 + gap / 2}
                  y={currY - 4}
                  textAnchor="middle"
                  fontSize={9}
                  fontWeight={700}
                  fill={g.color}
                >
                  {formatCompactINR(g.currVal)}
                </text>
              )}

              <text
                x={cx}
                y={chartHeight - 6}
                textAnchor="middle"
                fontSize={11}
                fontWeight={600}
                fill="#475569"
              >
                {g.label}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Legend + Insight */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 8,
          marginTop: 8,
          paddingTop: 8,
          borderTop: '1px solid var(--border)',
          fontSize: 11,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, color: 'var(--text-secondary)' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 9, height: 9, borderRadius: 3, background: '#cbd5e1' }} />
            {prevLabel}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
            <span style={{ width: 9, height: 9, borderRadius: 3, background: '#0f766e' }} />
            {currLabel}
          </span>
        </div>
        <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{insight}</span>
      </div>
    </div>
  );
}

function DailyPaceChart({ data }: { data: DashboardData }) {
  const series = data.dailySeries;
  const svgWidth = 320;
  const chartHeight = 130;
  const padX = 10;
  const topPad = 16;
  const bottomPad = 24;
  const plotW = svgWidth - padX * 2;
  const plotH = chartHeight - topPad - bottomPad;

  const maxTarget = Math.max(
    10000,
    data.safeBasePaise,
    data.totalExpensePaise
  );

  const points = series.map((pt, idx) => {
    const x = padX + (series.length > 1 ? (idx / (series.length - 1)) * plotW : 0);
    const y = topPad + plotH - (pt.cumulativeExpensePaise / maxTarget) * plotH;
    return { x, y, pt };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(topPad + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(topPad + plotH).toFixed(1)} Z`
      : '';

  const targetStartY = topPad + plotH;
  const targetEndY = topPad + plotH - (data.safeBasePaise / maxTarget) * plotH;

  return (
    <div>
      <svg
        viewBox={`0 0 ${svgWidth} ${chartHeight}`}
        style={{ width: '100%', height: 'auto', display: 'block' }}
        role="img"
        aria-label="Daily cumulative spending pace chart"
      >
        <defs>
          <linearGradient id="spendAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0f766e" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#0f766e" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        <line x1={padX} y1={topPad + plotH} x2={svgWidth - padX} y2={topPad + plotH} stroke="#e2e8f0" />
        <line x1={padX} y1={topPad} x2={svgWidth - padX} y2={topPad} stroke="#e2e8f0" strokeDasharray="3 3" />

        {/* Ideal linear pace line */}
        {data.safeBasePaise > 0 && (
          <line
            x1={padX}
            y1={targetStartY}
            x2={svgWidth - padX}
            y2={targetEndY}
            stroke="#94a3b8"
            strokeWidth={1.5}
            strokeDasharray="4 4"
          />
        )}

        {areaPath && <path d={areaPath} fill="url(#spendAreaGrad)" />}
        {linePath && <path d={linePath} fill="none" stroke="#0f766e" strokeWidth={2.5} strokeLinecap="round" />}

        <text x={padX} y={chartHeight - 6} fontSize={10} fill="#64748b">
          Day 1
        </text>
        <text x={svgWidth / 2} y={chartHeight - 6} textAnchor="middle" fontSize={10} fill="#64748b">
          Day {Math.ceil(data.daysInMonth / 2)}
        </text>
        <text x={svgWidth - padX} y={chartHeight - 6} textAnchor="end" fontSize={10} fill="#64748b">
          Day {data.daysInMonth}
        </text>
      </svg>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginTop: 8,
          paddingTop: 8,
          borderTop: '1px solid var(--border)',
          fontSize: 11,
          color: 'var(--text-secondary)',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
          <span style={{ width: 12, height: 3, borderRadius: 2, background: '#0f766e' }} />
          Cumulative Spend
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 12, height: 0, borderTop: '2px dashed #94a3b8' }} />
          {data.monthlyBudgetPaise ? 'Monthly Limit Pace' : 'Income Pace'}
        </span>
      </div>
    </div>
  );
}

export function DashboardScreen({
  user,
  refreshKey,
  onQuickAdd,
  onEditTransaction,
  onOpenProfile,
  onLockApp,
}: DashboardScreenProps) {
  const { t } = useLanguage();
  const [month, setMonth] = useState(getCurrentMonthKey());
  const cacheKey = `expense_tracker_dash_${user.id}_${month}`;
  const [data, setData] = useState<DashboardData | null>(() => {
    try {
      const raw = sessionStorage.getItem(cacheKey);
      return raw ? (JSON.parse(raw) as DashboardData) : null;
    } catch {
      return null;
    }
  });
  const [chartTab, setChartTab] = useState<'comparison' | 'pace'>('comparison');
  const [loading, setLoading] = useState(!data);
  const [error, setError] = useState('');
  const [balancesHidden, setBalancesHidden] = useState(
    () => localStorage.getItem(HIDE_BALANCES_KEY) === 'true'
  );
  const [aiDigest, setAiDigest] = useState<string | null>(null);
  const [digestBusy, setDigestBusy] = useState(false);

  async function handleAnalyzeMonth() {
    if (digestBusy) return;
    setDigestBusy(true);
    try {
      const provider = localStorage.getItem('expense_tracker_ai_provider') === 'groq' ? 'groq' : 'gemini';
      const language = localStorage.getItem('expense_tracker_lang') === 'ml' ? 'ml' : 'en';
      const res = await api.aiChat({
        messages: [
          {
            role: 'user',
            content:
              'Give a 3-bullet spending digest for this month, highlighting any spikes vs last month and 1 quick tip.',
          },
        ],
        provider,
        scope: 'this_month',
        language,
      });
      if (res.reply) setAiDigest(res.reply);
    } catch (err) {
      setAiDigest(err instanceof Error ? err.message : 'Unable to generate AI digest right now.');
    } finally {
      setDigestBusy(false);
    }
  }

  useEffect(() => {
    let active = true;
    let hasCached = false;
    try {
      const raw = sessionStorage.getItem(cacheKey);
      if (raw) {
        setData(JSON.parse(raw) as DashboardData);
        hasCached = true;
      } else {
        setData(null);
      }
    } catch {
      setData(null);
    }

    setLoading(!hasCached);
    setError('');

    api
      .getDashboard(month)
      .then((res) => {
        if (!active) return;
        setData(res);
        try {
          sessionStorage.setItem(cacheKey, JSON.stringify(res));
        } catch {
          // ignore
        }
      })
      .catch((err) => {
        if (active && !hasCached) {
          setError(err instanceof Error ? err.message : 'Failed to load dashboard');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [month, refreshKey, cacheKey]);

  function shiftMonth(delta: number) {
    const parsed = parse(month, 'yyyy-MM', new Date());
    const next = delta > 0 ? addMonths(parsed, 1) : subMonths(parsed, 1);
    setMonth(format(next, 'yyyy-MM'));
  }

  const safeBase = data?.safeBasePaise ?? 0;
  const spentPct = safeBase > 0 ? Math.min(100, Math.round(((data?.totalExpensePaise ?? 0) / safeBase) * 100)) : 0;
  const overLimit = (data?.safeToSpendMonthPaise ?? 0) < 0;
  const barColor =
    overLimit || spentPct >= 100
      ? '#fca5a5'
      : spentPct >= 80
        ? '#fcd34d'
        : '#5eead4';

  const incomeDelta = data
    ? getDeltaBadge(data.totalIncomePaise, data.previousMonth.totalIncomePaise)
    : null;
  const expenseDelta = data
    ? getDeltaBadge(data.totalExpensePaise, data.previousMonth.totalExpensePaise, true)
    : null;

  return (
    <div className="page-content">
      {/* Header + Profile + Month Switcher */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          paddingTop: 4,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <button
            type="button"
            onClick={onOpenProfile}
            aria-label="Open profile and security settings"
            style={{
              width: 38,
              height: 38,
              borderRadius: 999,
              border: 'none',
              background: 'linear-gradient(135deg, var(--indigo) 0%, var(--primary) 100%)',
              color: '#ffffff',
              fontSize: 15,
              fontWeight: 800,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            {user.name.slice(0, 1).toUpperCase()}
          </button>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--text-muted)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              Hi, {user.name}
            </div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>{t('dashboard')}</h1>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <button
            type="button"
            onClick={onLockApp}
            aria-label="Lock app"
            title="Lock app"
            style={{
              width: 34,
              height: 34,
              borderRadius: 999,
              border: '1px solid var(--border)',
              background: 'var(--surface)',
              color: 'var(--text-secondary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <Lock size={15} />
          </button>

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
                color: 'var(--text-secondary)',
              }}
            >
              <ChevronLeft size={15} />
            </button>
            <span style={{ fontSize: 12, fontWeight: 700, padding: '0 3px' }}>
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
                color: 'var(--text-secondary)',
              }}
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* Hero Safe-to-Spend Card */}
      {loading && !data ? (
        <DashboardSkeleton />
      ) : (
        <>
      <div
        className="card"
        onClick={() => {
          if (balancesHidden) setBalancesHidden(false);
        }}
        style={{
          padding: 18,
          background: overLimit
            ? 'linear-gradient(135deg, #991b1b 0%, #be123c 100%)'
            : 'linear-gradient(135deg, #0f766e 0%, #4338ca 100%)',
          color: '#ffffff',
          border: 'none',
          cursor: balancesHidden ? 'pointer' : 'default',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, opacity: 0.9, fontWeight: 600 }}>
            <ShieldCheck size={15} />
            <span>
              {overLimit ? t('overSafeToSpend') : t('safeToSpendLeft')} ({formatMonthLabel(month)})
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenProfile}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              background: 'rgba(255,255,255,0.16)',
              color: '#ffffff',
              border: 'none',
              borderRadius: 999,
              padding: '4px 9px',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <SlidersHorizontal size={12} />
            {data?.monthlyBudgetPaise ? t('editLimit') : t('setLimit')}
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginTop: 8,
          }}
        >
          <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: '-0.6px' }}>
            {balancesHidden ? '₹ ••••' : formatINR(data?.safeToSpendMonthPaise ?? 0)}
          </div>

          {data && data.remainingDaysInMonth > 0 && (
            <div
              style={{
                background: 'rgba(255, 255, 255, 0.16)',
                borderRadius: 12,
                padding: '6px 11px',
                textAlign: 'right',
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 800 }}>
                {formatINR(data.safeToSpendPerDayPaise)} / day
              </div>
              <div style={{ fontSize: 10, opacity: 0.85 }}>
                for {data.remainingDaysInMonth} remaining day{data.remainingDaysInMonth > 1 ? 's' : ''}
              </div>
            </div>
          )}
        </div>

        {/* Spend Progress Bar */}
        <div style={{ marginTop: 14 }}>
          <div
            style={{
              height: 7,
              borderRadius: 999,
              background: 'rgba(255, 255, 255, 0.2)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${spentPct}%`,
                height: '100%',
                borderRadius: 999,
                background: barColor,
                transition: 'width 0.3s ease',
              }}
            />
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 11,
              opacity: 0.88,
              marginTop: 6,
            }}
          >
            <span>
              Spent {formatINR(data?.totalExpensePaise ?? 0)}
              {safeBase > 0 ? ` (${spentPct}%)` : ''}
            </span>
            <span>
              {data?.monthlyBudgetPaise
                ? `Limit: ${formatINR(data.monthlyBudgetPaise)}`
                : `Based on Income: ${formatINR(data?.totalIncomePaise ?? 0)}`}
            </span>
          </div>
        </div>
      </div>

      {/* Smart Monthly Overview Grid */}
      <div className="card" style={{ padding: 14 }}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10, color: 'var(--text-secondary)' }}>
          {t('smartMonthlySummary')}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {/* Income */}
          <div style={{ padding: 11, borderRadius: 12, background: '#ecfdf5', border: '1px solid #a7f3d0' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)' }}>
                <ArrowDownLeft size={13} color="var(--income)" /> {t('income')}
              </span>
              {incomeDelta && (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    padding: '2px 6px',
                    borderRadius: 999,
                    background: incomeDelta.positive ? 'var(--income-soft)' : 'var(--expense-soft)',
                    color: incomeDelta.positive ? 'var(--income)' : 'var(--expense)',
                  }}
                >
                  {incomeDelta.text}
                </span>
              )}
            </div>
            <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--income)', marginTop: 4 }}>
              {formatINR(data?.totalIncomePaise ?? 0)}
            </div>
          </div>

          {/* Expenses */}
          <div style={{ padding: 11, borderRadius: 12, background: '#fff1f2', border: '1px solid #fecdd3' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)' }}>
                <ArrowUpRight size={13} color="var(--expense)" /> {t('expenses')}
              </span>
              {expenseDelta && (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    padding: '2px 6px',
                    borderRadius: 999,
                    background: expenseDelta.positive ? 'var(--income-soft)' : 'var(--expense-soft)',
                    color: expenseDelta.positive ? 'var(--income)' : 'var(--expense)',
                  }}
                >
                  {expenseDelta.text}
                </span>
              )}
            </div>
            <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--expense)', marginTop: 4 }}>
              {formatINR(data?.totalExpensePaise ?? 0)}
            </div>
          </div>

          {/* Remaining Balance */}
          <div style={{ padding: 11, borderRadius: 12, background: 'var(--sky-soft)', border: '1px solid #bae6fd' }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--sky)' }}>
              {t('remainingBalance')}
            </div>
            <div
              style={{
                fontSize: 17,
                fontWeight: 800,
                color: (data?.remainingBalancePaise ?? 0) >= 0 ? '#0369a1' : 'var(--expense)',
                marginTop: 4,
              }}
            >
              {formatINR(data?.remainingBalancePaise ?? 0)}
            </div>
          </div>

          {/* Savings */}
          <div style={{ padding: 11, borderRadius: 12, background: 'var(--violet-soft)', border: '1px solid #ddd6fe' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, color: 'var(--violet)' }}>
                <PiggyBank size={13} color="var(--violet)" /> {t('savings')}
              </span>
              {data && data.totalIncomePaise > 0 && (
                <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--violet)' }}>
                  {Math.max(0, data.savingsRatePct)}%
                </span>
              )}
            </div>
            <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--violet)', marginTop: 4 }}>
              {formatINR(data?.savingsPaise ?? 0)}
            </div>
          </div>
        </div>

        {/* Upcoming Payments Strip */}
        <Link
          to="/emis"
          style={{
            marginTop: 10,
            padding: '10px 12px',
            borderRadius: 12,
            background: 'var(--amber-soft)',
            border: '1px solid #fde68a',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 12,
            textDecoration: 'none',
            color: '#92400e',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, color: '#92400e' }}>
            <CalendarClock size={15} color="var(--amber)" />
            {t('upcomingEmis')}
          </span>
          <span style={{ fontWeight: 700, color: 'var(--text)' }}>
            {formatINR(data?.upcomingPaymentsPaise ?? 0)}{' '}
            <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>
              ({data?.upcomingPaymentsCount ?? 0} due)
            </span>
          </span>
        </Link>
      </div>

      {/* Visual Comparison & Pace Graph Card */}
      {data && (
        <div className="card" style={{ padding: 14 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              marginBottom: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700 }}>
              {chartTab === 'comparison' ? (
                <TrendingUp size={15} color="var(--primary)" />
              ) : (
                <TrendingDown size={15} color="var(--primary)" />
              )}
              <span>{chartTab === 'comparison' ? 'Month Comparison' : 'Daily Spend Pace'}</span>
            </div>

            <div
              style={{
                display: 'inline-flex',
                gap: 4,
                padding: 3,
                background: 'var(--surface-muted)',
                borderRadius: 999,
              }}
            >
              <button
                type="button"
                onClick={() => setChartTab('comparison')}
                style={{
                  border: 'none',
                  borderRadius: 999,
                  padding: '4px 9px',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                  background: chartTab === 'comparison' ? 'var(--surface)' : 'transparent',
                  color: chartTab === 'comparison' ? 'var(--text)' : 'var(--text-secondary)',
                }}
              >
                vs Last Month
              </button>
              <button
                type="button"
                onClick={() => setChartTab('pace')}
                style={{
                  border: 'none',
                  borderRadius: 999,
                  padding: '4px 9px',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                  background: chartTab === 'pace' ? 'var(--surface)' : 'transparent',
                  color: chartTab === 'pace' ? 'var(--text)' : 'var(--text-secondary)',
                }}
              >
                Daily Pace
              </button>
            </div>
          </div>

          {chartTab === 'comparison' ? (
            <ComparisonBarChart data={data} />
          ) : (
            <DailyPaceChart data={data} />
          )}
        </div>
      )}

      {/* One-Tap AI Spending Digest Card */}
      <div
        className="card"
        style={{
          padding: 14,
          background: 'linear-gradient(135deg, var(--indigo-soft) 0%, var(--violet-soft) 100%)',
          border: '1px solid #ddd6fe',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 700, color: 'var(--indigo)' }}>
            <Sparkles size={15} />
            <span>AI Monthly Spending Digest</span>
          </div>
          <button
            type="button"
            className="chip active"
            style={{ padding: '5px 11px', fontSize: 11, background: 'var(--indigo)', borderColor: 'var(--indigo)' }}
            onClick={handleAnalyzeMonth}
            disabled={digestBusy}
          >
            {digestBusy ? 'Analyzing...' : aiDigest ? 'Refresh' : 'Analyze My Month'}
          </button>
        </div>
        {aiDigest && (
          <div style={{ marginTop: 10, fontSize: 12.5, lineHeight: 1.5, color: 'var(--text)', whiteSpace: 'pre-wrap' }}>
            {aiDigest}
          </div>
        )}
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
            {t('recentActivity')} ({data?.transactionCount ?? 0})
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
            {t('viewAll')}
          </Link>
        </div>

        {loading ? (
          <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', fontSize: 14 }}>
            Loading dashboard...
          </div>
        ) : error ? (
          <div style={{ padding: 20, textAlign: 'center', color: 'var(--expense)', fontSize: 14 }}>
            {error}
          </div>
        ) : !data || data.recentTransactions.length === 0 ? (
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
            {data.recentTransactions.map((tx) => (
              <TransactionRow key={tx.id} transaction={tx} onClick={onEditTransaction} />
            ))}
          </div>
        )}
      </div>
        </>
      )}
    </div>
  );
}
