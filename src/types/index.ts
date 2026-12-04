export type TransactionType = 'income' | 'expense';

export type PaymentMode = 'upi' | 'cash' | 'card' | 'net_banking';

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
