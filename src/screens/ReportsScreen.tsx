import { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Download,
  PiggyBank,
} from 'lucide-react';
import type { FinancialReportData, ReportPeriod, TransactionType } from '../types';
import { api } from '../services/api';
import { formatCompactINR, formatINR } from '../utils/format';
import { CategoryIcon } from '../utils/icons';
import { DashboardSkeleton } from '../components/Skeleton';

interface ReportsScreenProps {
  refreshKey: number;
}

function SubPeriodBarChart({ report }: { report: FinancialReportData }) {
  const items = report.subPeriods;
  const maxVal = Math.max(
    10000,
    ...items.flatMap((i) => [i.incomePaise, i.expensePaise])
  );

  const svgW = 320;
  const svgH = 140;
  const padX = 8;
  const topPad = 16;
  const bottomPad = 24;
  const plotH = svgH - topPad - bottomPad;
  const groupW = (svgW - padX * 2) / Math.max(1, items.length);
  const barW = items.length > 6 ? 7 : 14;
  const gap = items.length > 6 ? 2 : 4;

  return (
    <div>
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
        role="img"
        aria-label={`${report.periodLabel} income and expense breakdown chart`}
      >
        {[0, 0.5, 1].map((r) => {
          const y = topPad + plotH * (1 - r);
          return (
            <line
              key={r}
              x1={padX}
              y1={y}
              x2={svgW - padX}
              y2={y}
              stroke="#e2e8f0"
              strokeDasharray={r === 0 ? undefined : '3 3'}
            />
          );
        })}

        {items.map((item, idx) => {
          const cx = padX + groupW * idx + groupW / 2;
          const incH = item.incomePaise > 0 ? Math.max(3, (item.incomePaise / maxVal) * plotH) : 1.5;
          const expH = item.expensePaise > 0 ? Math.max(3, (item.expensePaise / maxVal) * plotH) : 1.5;
          const incY = topPad + plotH - incH;
          const expY = topPad + plotH - expH;

          return (
            <g key={item.label}>
              <rect
                x={cx - barW - gap / 2}
                y={incY}
                width={barW}
                height={incH}
                rx={3}
                fill="#059669"
              />
              <rect
                x={cx + gap / 2}
                y={expY}
                width={barW}
                height={expH}
                rx={3}
                fill="#dc2626"
              />
              {items.length <= 5 && item.expensePaise > 0 && (
                <text
                  x={cx + barW / 2 + gap / 2}
                  y={expY - 4}
                  textAnchor="middle"
                  fontSize={8.5}
                  fontWeight={600}
                  fill="#dc2626"
                >
                  {formatCompactINR(item.expensePaise)}
                </text>
              )}
              <text
                x={cx}
                y={svgH - 6}
                textAnchor="middle"
                fontSize={items.length > 6 ? 8.5 : 10.5}
                fontWeight={600}
                fill="#475569"
              >
                {item.label}
              </text>
            </g>
          );
        })}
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 9, height: 9, borderRadius: 3, background: '#059669' }} />
            Income
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 9, height: 9, borderRadius: 3, background: '#dc2626' }} />
            Expenses
          </span>
        </div>
        <span>
          {report.startDate} to {report.endDate}
        </span>
      </div>
    </div>
  );
}

function CategoryDonutChart({
  categories,
  selectedId,
  onSelect,
}: {
  categories: FinancialReportData['categoryBreakdown'];
  selectedId: number | null;
  onSelect: (id: number | null) => void;
}) {
  const total = categories.reduce((s, c) => s + c.totalPaise, 0);
  if (total <= 0) return null;

  const size = 148;
  const cx = size / 2;
  const cy = size / 2;
  const r = 52;
  const circumference = 2 * Math.PI * r;

  let offset = 0;
  const selected = categories.find((c) => c.categoryId === selectedId) ?? null;

  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
      <div style={{ position: 'relative', width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Category donut breakdown">
          <g transform={`rotate(-90 ${cx} ${cy})`}>
            {categories.map((cat) => {
              const frac = cat.totalPaise / total;
              const dash = Math.max(2, frac * circumference);
              const dashArray = `${dash} ${circumference - dash}`;
              const currentOffset = offset;
              offset += dash;
              const isSelected = selectedId === cat.categoryId;

              return (
                <circle
                  key={cat.categoryId}
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill="none"
                  stroke={cat.categoryColor}
                  strokeWidth={isSelected ? 22 : 18}
                  strokeDasharray={dashArray}
                  strokeDashoffset={-currentOffset}
                  style={{ cursor: 'pointer', transition: 'stroke-width 0.15s ease' }}
                  onClick={() => onSelect(isSelected ? null : cat.categoryId)}
                />
              );
            })}
          </g>
        </svg>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            textAlign: 'center',
            padding: 18,
          }}
        >
          <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-muted)' }}>
            {selected ? selected.categoryName : 'Total'}
          </div>
          <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>
            {formatCompactINR(selected ? selected.totalPaise : total)}
          </div>
          {selected && (
            <div style={{ fontSize: 10, fontWeight: 700, color: selected.categoryColor }}>
              {selected.sharePct}%
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SixMonthTrendChart({
  trend,
}: {
  trend: NonNullable<FinancialReportData['monthlyTrend']>;
}) {
  const maxVal = Math.max(10000, ...trend.flatMap((t) => [t.incomePaise, t.expensePaise]));
  const svgW = 320;
  const svgH = 120;
  const padX = 8;
  const topPad = 14;
  const bottomPad = 22;
  const plotH = svgH - topPad - bottomPad;
  const groupW = (svgW - padX * 2) / Math.max(1, trend.length);
  const barW = 10;

  return (
    <svg viewBox={`0 0 ${svgW} ${svgH}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      {[0, 0.5, 1].map((r) => {
        const y = topPad + plotH * (1 - r);
        return (
          <line
            key={r}
            x1={padX}
            y1={y}
            x2={svgW - padX}
            y2={y}
            stroke="#e2e8f0"
            strokeDasharray={r === 0 ? undefined : '3 3'}
          />
        );
      })}
      {trend.map((t, idx) => {
        const cx = padX + groupW * idx + groupW / 2;
        const incH = t.incomePaise > 0 ? Math.max(3, (t.incomePaise / maxVal) * plotH) : 1.5;
        const expH = t.expensePaise > 0 ? Math.max(3, (t.expensePaise / maxVal) * plotH) : 1.5;
        return (
          <g key={t.month}>
            <rect x={cx - barW - 1.5} y={topPad + plotH - incH} width={barW} height={incH} rx={3} fill="#059669" />
            <rect x={cx + 1.5} y={topPad + plotH - expH} width={barW} height={expH} rx={3} fill="#dc2626" />
            <text x={cx} y={svgH - 5} textAnchor="middle" fontSize={9.5} fontWeight={600} fill="#475569">
              {t.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function ReportsScreen({ refreshKey }: ReportsScreenProps) {
  const now = new Date();
  const [period, setPeriod] = useState<ReportPeriod>('monthly');
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [quarter, setQuarter] = useState(Math.ceil((now.getMonth() + 1) / 3));
  const [breakdownType, setBreakdownType] = useState<TransactionType>('expense');
  const [selectedSliceId, setSelectedSliceId] = useState<number | null>(null);

  const [report, setReport] = useState<FinancialReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    api
      .getReport({
        period,
        year,
        month: period === 'monthly' ? month : undefined,
        quarter: period === 'quarterly' ? quarter : undefined,
      })
      .then((res) => {
        if (active) setReport(res);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load financial report');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [period, year, month, quarter, refreshKey]);

  function shiftPeriod(delta: number) {
    if (period === 'monthly') {
      let nextM = month + delta;
      let nextY = year;
      if (nextM < 1) {
        nextM = 12;
        nextY -= 1;
      } else if (nextM > 12) {
        nextM = 1;
        nextY += 1;
      }
      setYear(nextY);
      setMonth(nextM);
      return;
    }

    if (period === 'quarterly') {
      let nextQ = quarter + delta;
      let nextY = year;
      if (nextQ < 1) {
        nextQ = 4;
        nextY -= 1;
      } else if (nextQ > 4) {
        nextQ = 1;
        nextY += 1;
      }
      setYear(nextY);
      setQuarter(nextQ);
      return;
    }

    setYear((y) => y + delta);
  }

  function handleExportCsv() {
    if (!report) return;
    const rows = [
      ['Report Period', report.periodLabel],
      ['Date Range', `${report.startDate} to ${report.endDate}`],
      ['Total Income (INR)', (report.totalIncomePaise / 100).toFixed(2)],
      ['Total Expenses (INR)', (report.totalExpensePaise / 100).toFixed(2)],
      ['Net Savings (INR)', (report.netSavingsPaise / 100).toFixed(2)],
      ['Savings Rate (%)', String(report.savingsRatePct)],
      ['Average Daily Spend (INR)', (report.averageDailyExpensePaise / 100).toFixed(2)],
      [],
      ['Category', 'Type', 'Transactions', 'Total (INR)', 'Share (%)'],
      ...report.categoryBreakdown.map((c) => [
        `"${c.categoryName.replace(/"/g, '""')}"`,
        c.type,
        String(c.count),
        (c.totalPaise / 100).toFixed(2),
        `${c.sharePct}%`,
      ]),
    ];

    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `expense-report-${report.period}-${report.periodLabel.replace(/\s+/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const periodTitle = report
    ? report.periodLabel
    : period === 'monthly'
      ? `${year}-${String(month).padStart(2, '0')}`
      : period === 'quarterly'
        ? `Q${quarter} ${year}`
        : String(year);

  const categoriesForTab =
    report?.categoryBreakdown.filter((c) => c.type === breakdownType) ?? [];

  const expDiff = report
    ? report.totalExpensePaise - report.previousPeriod.totalExpensePaise
    : 0;

  return (
    <div className="page-content">
      {/* Header + Export */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
            Summaries
          </div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Financial Reports</h1>
        </div>
        {report && (
          <button
            type="button"
            className="chip"
            onClick={handleExportCsv}
            aria-label="Export CSV report"
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button>
        )}
      </div>

      {/* Period Type Tabs */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr 1fr',
          gap: 6,
          padding: 4,
          background: 'var(--surface-muted)',
          borderRadius: 12,
        }}
      >
        {(['monthly', 'quarterly', 'yearly'] as ReportPeriod[]).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setPeriod(p)}
            style={{
              padding: '8px 6px',
              borderRadius: 9,
              border: 'none',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              background: period === p ? 'var(--surface)' : 'transparent',
              color: period === p ? 'var(--text)' : 'var(--text-secondary)',
              boxShadow: period === p ? 'var(--shadow-sm)' : 'none',
              textTransform: 'capitalize',
            }}
          >
            {p}
          </button>
        ))}
      </div>

      {/* Period Navigation Bar */}
      <div
        className="card"
        style={{
          padding: '8px 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <button
          type="button"
          onClick={() => shiftPeriod(-1)}
          aria-label="Previous period"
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
            color: 'var(--text-secondary)',
          }}
        >
          <ChevronLeft size={16} />
        </button>

        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 15, fontWeight: 800 }}>{periodTitle}</div>
          {report && (
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {report.transactionCount} transaction{report.transactionCount === 1 ? '' : 's'}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => shiftPeriod(1)}
          aria-label="Next period"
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
            color: 'var(--text-secondary)',
          }}
        >
          <ChevronRight size={16} />
        </button>
      </div>

      {loading ? (
        <DashboardSkeleton />
      ) : error ? (
        <div style={{ padding: 20, textAlign: 'center', color: 'var(--expense)', fontSize: 14 }}>
          {error}
        </div>
      ) : report && (
        <>
          {/* Summary Grid */}
          <div className="card" style={{ padding: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div style={{ padding: 11, borderRadius: 12, background: '#ecfdf5', border: '1px solid #a7f3d0' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  <ArrowDownLeft size={13} color="var(--income)" /> Total Income
                </div>
                <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--income)', marginTop: 4 }}>
                  {formatINR(report.totalIncomePaise)}
                </div>
              </div>

              <div style={{ padding: 11, borderRadius: 12, background: '#fff1f2', border: '1px solid #fecdd3' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  <ArrowUpRight size={13} color="var(--expense)" /> Total Expenses
                </div>
                <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--expense)', marginTop: 4 }}>
                  {formatINR(report.totalExpensePaise)}
                </div>
              </div>

              <div style={{ padding: 11, borderRadius: 12, background: 'var(--violet-soft)', border: '1px solid #ddd6fe' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, color: 'var(--violet)' }}>
                    <PiggyBank size={13} color="var(--violet)" /> Net Savings
                  </span>
                  {report.totalIncomePaise > 0 && (
                    <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--violet)' }}>
                      {report.savingsRatePct}%
                    </span>
                  )}
                </div>
                <div
                  style={{
                    fontSize: 17,
                    fontWeight: 800,
                    color: report.netSavingsPaise >= 0 ? 'var(--violet)' : 'var(--expense)',
                    marginTop: 4,
                  }}
                >
                  {formatINR(report.netSavingsPaise)}
                </div>
              </div>

              <div style={{ padding: 11, borderRadius: 12, background: 'var(--sky-soft)', border: '1px solid #bae6fd' }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--sky)' }}>
                  Avg Daily Spend
                </div>
                <div style={{ fontSize: 17, fontWeight: 800, color: '#0369a1', marginTop: 4 }}>
                  {formatINR(report.averageDailyExpensePaise)}
                </div>
              </div>
            </div>

            <div
              style={{
                marginTop: 10,
                padding: '9px 12px',
                borderRadius: 10,
                background: 'var(--surface-muted)',
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--text-secondary)',
              }}
            >
              {expDiff < 0
                ? `Expenses are ${formatINR(Math.abs(expDiff))} lower than ${report.prevLabel}.`
                : expDiff > 0
                  ? `Expenses are ${formatINR(expDiff)} higher than ${report.prevLabel}.`
                  : `Expenses match ${report.prevLabel}.`}
            </div>
          </div>

          {/* Trend Chart */}
          <div className="card" style={{ padding: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700, marginBottom: 12 }}>
              <BarChart3 size={15} color="var(--primary)" />
              <span>
                {period === 'monthly'
                  ? 'Weekly Breakdown'
                  : period === 'quarterly'
                    ? 'Monthly Breakdown in Quarter'
                    : 'Monthly Breakdown in Year'}
              </span>
            </div>
            <SubPeriodBarChart report={report} />
          </div>

          {/* Category Breakdown */}
          <div className="card" style={{ padding: 14 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <span style={{ fontSize: 14, fontWeight: 700 }}>Category Breakdown</span>
              <div
                style={{
                  display: 'inline-flex',
                  gap: 4,
                  padding: 3,
                  background: 'var(--surface-muted)',
                  borderRadius: 999,
                }}
              >
                {(['expense', 'income'] as TransactionType[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setBreakdownType(t)}
                    style={{
                      border: 'none',
                      borderRadius: 999,
                      padding: '4px 10px',
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                      background: breakdownType === t ? 'var(--surface)' : 'transparent',
                      color: breakdownType === t ? 'var(--text)' : 'var(--text-secondary)',
                      textTransform: 'capitalize',
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {categoriesForTab.length === 0 ? (
              <div style={{ padding: '18px 0', textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
                No {breakdownType} entries in {report.periodLabel}.
              </div>
            ) : (
              <>
                <CategoryDonutChart
                  categories={categoriesForTab}
                  selectedId={selectedSliceId}
                  onSelect={setSelectedSliceId}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {categoriesForTab.map((cat) => (
                    <div
                      key={`${cat.type}-${cat.categoryId}`}
                      onClick={() =>
                        setSelectedSliceId(selectedSliceId === cat.categoryId ? null : cat.categoryId)
                      }
                      style={{
                        cursor: 'pointer',
                        padding: selectedSliceId === cat.categoryId ? '6px 8px' : 0,
                        borderRadius: 10,
                        background:
                          selectedSliceId === cat.categoryId ? 'var(--surface-muted)' : 'transparent',
                      }}
                    >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 5 }}>
                      <div
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 9,
                          background: `${cat.categoryColor}1A`,
                          color: cat.categoryColor,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <CategoryIcon name={cat.categoryIcon} size={15} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{cat.categoryName}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {cat.count} entr{cat.count === 1 ? 'y' : 'ies'} • {cat.sharePct}%
                        </div>
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 700 }}>{formatINR(cat.totalPaise)}</div>
                    </div>
                    <div
                      style={{
                        height: 6,
                        borderRadius: 999,
                        background: 'var(--surface-muted)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.min(100, cat.sharePct)}%`,
                          height: '100%',
                          borderRadius: 999,
                          background: cat.categoryColor,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              </>
            )}
          </div>

          {/* 6-Month Spending Trend */}
          {report.monthlyTrend && report.monthlyTrend.length > 0 && (
            <div className="card" style={{ padding: 14 }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>
                6-Month Spending Trend
              </div>
              <SixMonthTrendChart trend={report.monthlyTrend} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
