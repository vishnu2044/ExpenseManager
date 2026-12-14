export type TransactionType = 'income' | 'expense';

export type PaymentMode = 'upi' | 'cash' | 'card' | 'net_banking';

export interface UserProfile {
  id: number;
  name: string;
  phone: string;
  monthlyBudgetPaise: number | null;
  salaryPaise?: number | null;
  salaryDay?: number | null;
  lastSalaryMonth?: string | null;
  biometricEnabled: boolean;
  createdAt?: string;
}

export interface AuthResponse {
  token: string;
  user: UserProfile;
}

export interface Category {
  id: number;
  name: string;
  type: TransactionType;
  icon: string;
  color: string;
  isDefault: boolean;
  isArchived: boolean;
  transactionCount?: number;
  createdAt?: string;
}

export interface Transaction {
  id: number;
  type: TransactionType;
  amountPaise: number;
  date: string; // YYYY-MM-DD
  categoryId: number;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  paymentMode: PaymentMode;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionSummary {
  totalIncomePaise: number;
  totalExpensePaise: number;
  netBalancePaise: number;
  count: number;
}

export interface TransactionListResponse {
  transactions: Transaction[];
  summary: TransactionSummary;
}

export interface TransactionFilters {
  month?: string; // YYYY-MM
  startDate?: string;
  endDate?: string;
  type?: TransactionType | '';
  categoryIds?: number[];
  paymentModes?: PaymentMode[];
  q?: string;
  limit?: number;
}

export interface DailySpendPoint {
  day: number;
  expensePaise: number;
  cumulativeExpensePaise: number;
}

export interface PreviousMonthSummary {
  month: string;
  totalIncomePaise: number;
  totalExpensePaise: number;
  remainingBalancePaise: number;
  savingsPaise: number;
}

export interface DashboardData {
  month: string;
  daysInMonth: number;
  remainingDaysInMonth: number;
  monthlyBudgetPaise: number | null;
  safeBasePaise: number;
  safeToSpendMonthPaise: number;
  safeToSpendPerDayPaise: number;
  totalIncomePaise: number;
  totalExpensePaise: number;
  remainingBalancePaise: number;
  savingsPaise: number;
  savingsRatePct: number;
  upcomingPaymentsPaise: number;
  upcomingPaymentsCount: number;
  transactionCount: number;
  previousMonth: PreviousMonthSummary;
  dailySeries: DailySpendPoint[];
  recentTransactions: Transaction[];
}

export type ReportPeriod = 'monthly' | 'quarterly' | 'yearly';

export interface ReportCategoryBreakdown {
  categoryId: number;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  type: TransactionType;
  totalPaise: number;
  count: number;
  sharePct: number;
}

export interface ReportSubPeriod {
  label: string;
  incomePaise: number;
  expensePaise: number;
}

export interface FinancialReportData {
  period: ReportPeriod;
  year: number;
  month?: number;
  quarter?: number;
  periodLabel: string;
  prevLabel: string;
  startDate: string;
  endDate: string;
  daysInPeriod: number;
  totalIncomePaise: number;
  totalExpensePaise: number;
  netSavingsPaise: number;
  savingsRatePct: number;
  averageDailyExpensePaise: number;
  transactionCount: number;
  previousPeriod: {
    totalIncomePaise: number;
    totalExpensePaise: number;
    netSavingsPaise: number;
  };
  categoryBreakdown: ReportCategoryBreakdown[];
  subPeriods: ReportSubPeriod[];
  monthlyTrend?: {
    month: string;
    label: string;
    incomePaise: number;
    expensePaise: number;
  }[];
}

export interface EmiItem {
  id: number;
  title: string;
  lender: string;
  principalPaise: number;
  emiAmountPaise: number;
  interestRate: number;
  tenureMonths: number;
  paidMonths: number;
  remainingMonths: number;
  outstandingBalancePaise: number;
  progressPct: number;
  dueDay: number;
  startDate: string;
  reminderEnabled: boolean;
  reminderDaysBefore: number;
  lastPaidMonth: string | null;
  expenseLoggedForLastPaidMonth?: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EmiPayload {
  title: string;
  lender: string;
  principalPaise?: number | null;
  emiAmountPaise: number;
  interestRate?: number;
  tenureMonths: number;
  paidMonths?: number;
  dueDay: number;
  startDate: string;
  reminderEnabled: boolean;
  reminderDaysBefore: number;
}

export type AiProvider = 'gemini' | 'groq';

export type AiModelStatus = 'available' | 'rotating' | 'cooldown' | 'exhausted' | 'unavailable';

export type AiChatScope = 'auto' | 'this_month' | 'last_month' | 'none';

export interface AiTokenUsage {
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface AiModelInfo {
  id: string;
  displayName: string;
  status: AiModelStatus;
  rpmUsed: number;
  rpmLimit: number;
  rpdUsed: number;
  rpdLimit: number;
  rpdRemaining?: number;
  tpmLimit?: number;
  tpmRemaining?: number | null;
  resetRequests?: string | null;
  resetTokens?: string | null;
  tokensToday: number;
  cooldownSecondsRemaining: number;
  lastError: string | null;
}

export interface AiModelsResponse {
  configured: boolean;
  models: AiModelInfo[];
  gemini?: {
    configured: boolean;
    models: AiModelInfo[];
  };
  groq?: {
    configured: boolean;
    models: AiModelInfo[];
  };
}

export interface AiChatMessage {
  role: 'user' | 'assistant';
  content: string;
  provider?: AiProvider;
  modelUsed?: string;
  usage?: AiTokenUsage;
  contextSummary?: string;
}

export interface AiChatResponse {
  jobId?: number;
  status?: 'pending' | 'completed' | 'failed';
  reply?: string;
  provider?: AiProvider;
  modelUsed?: string;
  usage?: AiTokenUsage;
  contextSummary?: string;
}

export interface AiChatJob {
  id: number;
  question: string;
  reply: string | null;
  provider: AiProvider;
  modelUsed: string | null;
  contextSummary: string | null;
  status: 'pending' | 'completed' | 'failed';
  errorMessage: string | null;
  notified: boolean;
  createdAt: string;
  completedAt: string | null;
}

export interface AiCategorizeResponse {
  matchedCategory: string | null;
  suggestedNewCategory: string | null;
  confidence: number;
  modelUsed: string;
  provider?: AiProvider;
}

export type SavingsGoalKind = 'goal' | 'mutual_fund';

export interface SavingsGoal {
  id: number;
  name: string;
  kind: SavingsGoalKind;
  currentAmountPaise: number;
  targetAmountPaise: number | null;
  monthlySipPaise: number | null;
  targetDate: string | null;
  note: string;
  progressPct: number;
  remainingPaise: number;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SavingsGoalPayload {
  name: string;
  kind: SavingsGoalKind;
  currentAmountPaise: number;
  targetAmountPaise?: number | null;
  monthlySipPaise?: number | null;
  targetDate?: string | null;
  note?: string;
}

export interface CategoryBudgetItem {
  budgetId: number | null;
  categoryId: number;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  month: string;
  limitPaise: number | null;
  spentPaise: number;
  pct: number;
  status: 'unset' | 'ok' | 'warning' | 'over';
}

export type FriendIouDirection = 'lent' | 'borrowed';

export interface FriendIou {
  id: number;
  direction: FriendIouDirection;
  friendName: string;
  amountPaise: number;
  txDate: string;
  remindAfterDays: number | null;
  remindOnSalary: boolean;
  remindDate: string | null;
  paymentMode: PaymentMode;
  note: string;
  isSettled: boolean;
  settledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FriendIouPayload {
  direction: FriendIouDirection;
  friendName: string;
  amountPaise: number;
  txDate: string;
  remindAfterDays?: number | null;
  remindOnSalary?: boolean;
  remindDate?: string | null;
  paymentMode: PaymentMode;
  note?: string;
  logTransaction?: boolean;
}

export type WalletKind = 'bank' | 'cash' | 'card' | 'other';

export interface WalletItem {
  id: number;
  name: string;
  kind: WalletKind;
  balancePaise: number;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WalletTransfer {
  id: number;
  fromWalletId: number | null;
  fromWalletName: string | null;
  toWalletId: number | null;
  toWalletName: string | null;
  amountPaise: number;
  action: 'withdraw' | 'deposit' | 'transfer' | 'adjust';
  txDate: string;
  note: string;
  createdAt: string;
}
