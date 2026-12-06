import type {
  Category,
  PaymentMode,
  Transaction,
  TransactionFilters,
  TransactionListResponse,
  TransactionType,
} from '../types';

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

async function request<T>(url: string, options?: RequestInit): Promise<T> {
    const res = await fetch(`${API_BASE_URL}${url}`, {
      headers: {
        'Content-Type': 'application/json',
        ...(options?.headers ?? {}),
      },
      ...options,
    });

    const body = await res.json().catch(() => ({}));
    if(!res.ok) {
      throw new ApiError(body.error || 'Request failed', res.status, body);
}
return body as T;
}

export const api = {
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
};
