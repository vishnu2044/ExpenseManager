import { format, isToday, isValid, isYesterday, parseISO } from 'date-fns';
import type { PaymentMode } from '../types';

export const PAYMENT_MODES: { value: PaymentMode; label: string; shortLabel: string }[] = [
  { value: 'upi', label: 'UPI', shortLabel: 'UPI' },
  { value: 'cash', label: 'Cash', shortLabel: 'Cash' },
  { value: 'card', label: 'Card', shortLabel: 'Card' },
  { value: 'net_banking', label: 'Net Banking', shortLabel: 'NetBank' },
];

export function getPaymentModeLabel(mode: PaymentMode): string {
  return PAYMENT_MODES.find((m) => m.value === mode)?.label ?? mode;
}

export function formatINR(paise: number, options?: { showSign?: boolean }): string {
  const absRupees = Math.abs(paise) / 100;
  const hasDecimals = Math.abs(paise) % 100 !== 0;

  const formatted = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(absRupees);

  if (paise < 0) return `-${formatted}`;
  if (options?.showSign && paise > 0) return `+${formatted}`;
  return formatted;
}

export function formatCompactINR(paise: number): string {
  const rupees = Math.abs(paise) / 100;
  const sign = paise < 0 ? '-' : '';
  if (rupees >= 10000000) return `${sign}₹${(rupees / 10000000).toFixed(1).replace(/\.0$/, '')}Cr`;
  if (rupees >= 100000) return `${sign}₹${(rupees / 100000).toFixed(1).replace(/\.0$/, '')}L`;
  if (rupees >= 1000) return `${sign}₹${(rupees / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return `${sign}₹${Math.round(rupees)}`;
}

export function parseRupeesToPaise(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100);
}

export function paiseToRupeesInput(paise: number): string {
  const rupees = paise / 100;
  return paise % 100 === 0 ? String(rupees) : rupees.toFixed(2);
}

export function formatDateGroupLabel(isoDate: string): string {
  if (!isoDate) return 'Unknown Date';
  const parsed = parseISO(isoDate);
  if (!isValid(parsed)) return isoDate;
  if (isToday(parsed)) return 'Today';
  if (isYesterday(parsed)) return 'Yesterday';
  return format(parsed, 'EEE, dd MMM yyyy');
}

export function formatMonthLabel(yyyyMm: string): string {
  const [y, m] = yyyyMm.split('-').map(Number);
  const dt = new Date(y, m - 1, 1);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !isValid(dt)) return yyyyMm;
  return format(dt, 'MMMM yyyy');
}

export function getCurrentMonthKey(): string {
  return format(new Date(), 'yyyy-MM');
}

export function getTodayIso(): string {
  return format(new Date(), 'yyyy-MM-dd');
}
