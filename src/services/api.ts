import type {
  AiCategorizeResponse,
  AiChatJob,
  AiChatMessage,
  AiChatResponse,
  AiChatScope,
  AiModelsResponse,
  AiProvider,
  AuthResponse,
  Category,
  CategoryBudgetItem,
  DashboardData,
  EmiItem,
  EmiPayload,
  FinancialReportData,
  FriendIou,
  FriendIouPayload,
  PaymentMode,
  ReportPeriod,
  SavingsGoal,
  SavingsGoalPayload,
  Transaction,
  TransactionFilters,
  TransactionListResponse,
  TransactionType,
  UserProfile,
  WalletItem,
  WalletKind,
  WalletTransfer,
} from '../types';
import { getTodayIso } from '../utils/format';

const TOKEN_STORAGE_KEY = 'expense_tracker_auth_token';
const SAVED_PROFILE_KEY = 'expense_tracker_saved_profile';

export class ApiError extends Error {
  status: number;
  code?: string;
  data?: Record<string, unknown>;

  constructor(message: string, status: number, data?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = typeof data?.error === 'string' ? data.error : undefined;
    this.data = data;
  }
}

const API_BASE_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

let unauthorizedHandler: (() => void) | null = null;
export function setUnauthorizedHandler(fn: (() => void) | null) {
  unauthorizedHandler = fn;
}

export const authStorage = {
  getToken(): string | null {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  },
  setSession(token: string, user: UserProfile) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
    localStorage.setItem(SAVED_PROFILE_KEY, JSON.stringify(user));
  },
  getSavedProfile(): UserProfile | null {
    try {
      const raw = localStorage.getItem(SAVED_PROFILE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (typeof parsed?.phone === 'string' && typeof parsed?.name === 'string') {
        return {
          id: typeof parsed.id === 'number' ? parsed.id : 0,
          name: parsed.name,
          phone: parsed.phone,
          monthlyBudgetPaise:
            typeof parsed.monthlyBudgetPaise === 'number' ? parsed.monthlyBudgetPaise : null,
          salaryPaise: typeof parsed.salaryPaise === 'number' ? parsed.salaryPaise : null,
          salaryDay: typeof parsed.salaryDay === 'number' ? parsed.salaryDay : null,
          lastSalaryMonth: typeof parsed.lastSalaryMonth === 'string' ? parsed.lastSalaryMonth : null,
          biometricEnabled: Boolean(parsed.biometricEnabled),
        };
      }
      return null;
    } catch {
      return null;
    }
  },
  updateSavedProfile(user: UserProfile) {
    localStorage.setItem(SAVED_PROFILE_KEY, JSON.stringify(user));
  },
  clearToken() {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  },
  clearAll() {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(SAVED_PROFILE_KEY);
  },
};

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const token = authStorage.getToken();
  const res = await fetch(`${API_BASE_URL}${url}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options?.headers ?? {}),
    },
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith('/api/auth/login') && !url.startsWith('/api/auth/register')) {
      unauthorizedHandler?.();
    }
    throw new ApiError(body.error || 'Request failed', res.status, body);
  }
  return body as T;
}

export const api = {
  // Auth & Profile
  register(payload: {
    name: string;
    phone: string;
    pin: string;
    monthlyBudgetPaise?: number | null;
    biometricEnabled?: boolean;
  }): Promise<AuthResponse> {
    return request<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  login(payload: { phone: string; pin: string }): Promise<AuthResponse> {
    return request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getMe(): Promise<{ user: UserProfile }> {
    return request<{ user: UserProfile }>('/api/auth/me');
  },

  updateProfile(payload: {
    name?: string;
    phone?: string;
    monthlyBudgetPaise?: number | null;
    salaryPaise?: number | null;
    salaryDay?: number | null;
    biometricEnabled?: boolean;
    currentPin?: string;
    newPin?: string;
  }): Promise<{ user: UserProfile }> {
    return request<{ user: UserProfile }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  // Dashboard & Reports
  getDashboard(month: string): Promise<DashboardData> {
    const sp = new URLSearchParams({ month, today: getTodayIso() });
    return request<DashboardData>(`/api/dashboard?${sp.toString()}`);
  },

  getReport(params: {
    period: ReportPeriod;
    year: number;
    month?: number;
    quarter?: number;
  }): Promise<FinancialReportData> {
    const sp = new URLSearchParams({
      period: params.period,
      year: String(params.year),
    });
    if (params.month !== undefined) sp.set('month', String(params.month));
    if (params.quarter !== undefined) sp.set('quarter', String(params.quarter));
    return request<FinancialReportData>(`/api/reports?${sp.toString()}`);
  },

  // Categories
  getCategories(params?: { includeArchived?: boolean; type?: TransactionType }): Promise<Category[]> {
    const sp = new URLSearchParams();
    if (params?.includeArchived) sp.set('includeArchived', 'true');
    if (params?.type) sp.set('type', params.type);
    const qs = sp.toString();
    return request<Category[]>(`/api/categories${qs ? `?${qs}` : ''}`);
  },

  createCategory(payload: {
    name: string;
    type: TransactionType;
    icon: string;
    color: string;
  }): Promise<Category> {
    return request<Category>('/api/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateCategory(
    id: number,
    payload: Partial<{ name: string; icon: string; color: string; isArchived: boolean }>
  ): Promise<Category> {
    return request<Category>(`/api/categories/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  deleteCategory(id: number, reassignToId?: number): Promise<{ ok: boolean }> {
    const qs = reassignToId ? `?reassignToId=${reassignToId}` : '';
    return request<{ ok: boolean }>(`/api/categories/${id}${qs}`, {
      method: 'DELETE',
    });
  },

  // Transactions
  getTransactions(filters: TransactionFilters = {}): Promise<TransactionListResponse> {
    const sp = new URLSearchParams();
    if (filters.month) sp.set('month', filters.month);
    if (filters.startDate) sp.set('startDate', filters.startDate);
    if (filters.endDate) sp.set('endDate', filters.endDate);
    if (filters.type) sp.set('type', filters.type);
    if (filters.categoryIds && filters.categoryIds.length > 0) {
      sp.set('categoryIds', filters.categoryIds.join(','));
    }
    if (filters.paymentModes && filters.paymentModes.length > 0) {
      sp.set('paymentModes', filters.paymentModes.join(','));
    }
    if (filters.q?.trim()) sp.set('q', filters.q.trim());
    if (filters.limit) sp.set('limit', String(filters.limit));

    const qs = sp.toString();
    return request<TransactionListResponse>(`/api/transactions${qs ? `?${qs}` : ''}`);
  },

  createTransaction(payload: {
    type: TransactionType;
    amountPaise: number;
    date: string;
    categoryId: number;
    paymentMode: PaymentMode;
    note: string;
    savingsGoalId?: number | null;
  }): Promise<Transaction> {
    return request<Transaction>('/api/transactions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateTransaction(
    id: number,
    payload: {
      type: TransactionType;
      amountPaise: number;
      date: string;
      categoryId: number;
      paymentMode: PaymentMode;
      note: string;
    }
  ): Promise<Transaction> {
    return request<Transaction>(`/api/transactions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  deleteTransaction(id: number): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>(`/api/transactions/${id}`, {
      method: 'DELETE',
    });
  },

  // EMIs
  getEmis(): Promise<EmiItem[]> {
    return request<EmiItem[]>('/api/emis');
  },

  createEmi(payload: EmiPayload): Promise<EmiItem> {
    return request<EmiItem>('/api/emis', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateEmi(id: number, payload: EmiPayload): Promise<EmiItem> {
    return request<EmiItem>(`/api/emis/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  markEmiPaid(
    id: number,
    payload: { month: string; date?: string; paymentMode?: PaymentMode }
  ): Promise<EmiItem> {
    return request<EmiItem>(`/api/emis/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ action: 'mark_paid', ...payload }),
    });
  },

  unmarkEmiPaid(id: number, month: string): Promise<EmiItem> {
    return request<EmiItem>(`/api/emis/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ action: 'unmark_paid', month }),
    });
  },

  deleteEmi(id: number): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>(`/api/emis/${id}`, {
      method: 'DELETE',
    });
  },

  // AI (Gemini & Groq Free APIs)
  getAiModels(refresh = false, provider: AiProvider = 'gemini'): Promise<AiModelsResponse> {
    const params = new URLSearchParams();
    if (refresh) params.set('refresh', 'true');
    params.set('provider', provider);
    return request<AiModelsResponse>(`/api/ai/models?${params.toString()}`);
  },

  aiChat(payload: {
    messages: Pick<AiChatMessage, 'role' | 'content'>[];
    provider?: AiProvider;
    scope?: AiChatScope;
    categoryFilter?: string | null;
    language?: 'en' | 'ml';
    async?: boolean;
  }): Promise<AiChatResponse> {
    return request<AiChatResponse>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getAiChatJobs(): Promise<{ jobs: AiChatJob[] }> {
    return request<{ jobs: AiChatJob[] }>('/api/ai/chat-jobs');
  },

  ackAiChatJobs(jobIds: number[]): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>('/api/ai/chat-jobs/ack', {
      method: 'POST',
      body: JSON.stringify({ jobIds }),
    });
  },

  clearAiChatJobs(): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>('/api/ai/chat-jobs', {
      method: 'DELETE',
    });
  },

  categorizeExpense(payload: {
    amountRupees?: number;
    note: string;
    type?: TransactionType;
    provider?: AiProvider;
  }): Promise<AiCategorizeResponse> {
    return request<AiCategorizeResponse>('/api/ai/categorize-expense', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Savings Goals & Mutual Funds
  getSavings(): Promise<SavingsGoal[]> {
    return request<SavingsGoal[]>('/api/savings');
  },

  createSavings(payload: SavingsGoalPayload): Promise<SavingsGoal> {
    return request<SavingsGoal>('/api/savings', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateSavings(id: number, payload: SavingsGoalPayload): Promise<SavingsGoal> {
    return request<SavingsGoal>(`/api/savings/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  contributeSavings(
    id: number,
    payload: {
      amountPaise: number;
      deductFromBalance?: boolean;
      paymentMode?: PaymentMode;
      date?: string;
    }
  ): Promise<SavingsGoal> {
    return request<SavingsGoal>(`/api/savings/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ action: 'contribute', ...payload }),
    });
  },

  deleteSavings(id: number): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>(`/api/savings/${id}`, {
      method: 'DELETE',
    });
  },

  // Category Budgets
  getBudgets(month: string): Promise<{ month: string; budgets: CategoryBudgetItem[] }> {
    return request<{ month: string; budgets: CategoryBudgetItem[] }>(
      `/api/budgets?month=${encodeURIComponent(month)}`
    );
  },

  saveBudget(payload: {
    categoryId: number;
    month: string;
    limitPaise: number;
  }): Promise<{ budgetId: number; categoryId: number; month: string; limitPaise: number }> {
    return request('/api/budgets', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  copyPreviousBudgets(month: string): Promise<{ ok: boolean; copiedCount: number }> {
    return request('/api/budgets/copy-previous', {
      method: 'POST',
      body: JSON.stringify({ month }),
    });
  },

  deleteBudget(budgetId: number): Promise<{ ok: boolean }> {
    return request(`/api/budgets/${budgetId}`, {
      method: 'DELETE',
    });
  },

  // Friends Lent & Borrowed (IOUs)
  getFriends(): Promise<{ items: FriendIou[] }> {
    return request<{ items: FriendIou[] }>('/api/friends');
  },

  createFriend(payload: FriendIouPayload): Promise<FriendIou> {
    return request<FriendIou>('/api/friends', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  settleFriend(id: number): Promise<FriendIou> {
    return request<FriendIou>(`/api/friends/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ action: 'settle' }),
    });
  },

  unsettleFriend(id: number): Promise<FriendIou> {
    return request<FriendIou>(`/api/friends/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ action: 'unsettle' }),
    });
  },

  deleteFriend(id: number): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>(`/api/friends/${id}`, {
      method: 'DELETE',
    });
  },

  // Cash & Wallets Management
  getWallets(): Promise<{ wallets: WalletItem[]; transfers: WalletTransfer[] }> {
    return request<{ wallets: WalletItem[]; transfers: WalletTransfer[] }>('/api/wallets');
  },

  createWallet(payload: {
    name: string;
    kind: WalletKind;
    balancePaise: number;
  }): Promise<WalletItem> {
    return request<WalletItem>('/api/wallets', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateWallet(
    id: number,
    payload: { name?: string; balancePaise?: number }
  ): Promise<WalletItem> {
    return request<WalletItem>(`/api/wallets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  moveWalletFunds(payload: {
    action: 'withdraw' | 'deposit' | 'transfer' | 'adjust';
    fromWalletId?: number | null;
    toWalletId?: number | null;
    amountPaise: number;
    txDate?: string;
    note?: string;
  }): Promise<{ ok: boolean }> {
    return request('/api/wallets/move', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteWallet(id: number): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>(`/api/wallets/${id}`, {
      method: 'DELETE',
    });
  },
};
