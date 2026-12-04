import type { Transaction } from '../types';
import { formatINR, getPaymentModeLabel } from '../utils/format';
import { CategoryIcon } from '../utils/icons';

interface TransactionRowProps {
  transaction: Transaction;
  onClick: (tx: Transaction) => void;
}

export function TransactionRow({ transaction, onClick }: TransactionRowProps) {
  const isIncome = transaction.type === 'income';

  return (
    <button
      type="button"
      onClick={() => onClick(transaction)}
      style={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '12px 14px',
        background: 'transparent',
        border: 'none',
        borderBottom: '1px solid var(--border)',
        textAlign: 'left',
        cursor: 'pointer',
      }}
    >
      <div
        style={{
          width: 40,
          height: 40,
          borderRadius: 12,
          backgroundColor: `${transaction.categoryColor}1A`,
          color: transaction.categoryColor,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <CategoryIcon name={transaction.categoryIcon} size={19} />
      </div>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 14,
            fontWeight: 600,
            color: 'var(--text)',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <span
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {transaction.note || transaction.categoryName}
          </span>
        </div>
        <div
          style={{
            fontSize: 12,
            color: 'var(--text-muted)',
            marginTop: 2,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <span>{transaction.categoryName}</span>
          <span>•</span>
          <span
            style={{
              background: 'var(--surface-muted)',
              color: 'var(--text-secondary)',
              padding: '1px 7px',
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 600,
            }}
          >
            {getPaymentModeLabel(transaction.paymentMode)}
          </span>
        </div>
      </div>

      <div
        style={{
          fontSize: 15,
          fontWeight: 700,
          color: isIncome ? 'var(--income)' : 'var(--text)',
          flexShrink: 0,
        }}
      >
        {isIncome ? '+' : '-'}
        {formatINR(transaction.amountPaise)}
      </div>
    </button>
  );
}
