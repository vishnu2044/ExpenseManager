import { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  Plus,
  RotateCcw,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { FriendIou, FriendIouDirection, PaymentMode, UserProfile } from '../types';
import { api } from '../services/api';
import {
  formatINR,
  getTodayIso,
  parseRupeesToPaise,
  PAYMENT_MODES,
} from '../utils/format';
import { CardsSkeleton } from '../components/Skeleton';

interface FriendsScreenProps {
  user: UserProfile;
  refreshKey: number;
  onChanged: () => void;
}

export function FriendsScreen({ user, refreshKey, onChanged }: FriendsScreenProps) {
  const [items, setItems] = useState<FriendIou[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'lent' | 'borrowed' | 'settled'>('lent');

  // Create modal
  const [modalOpen, setModalOpen] = useState(false);
  const [direction, setDirection] = useState<FriendIouDirection>('lent');
  const [friendName, setFriendName] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [txDate, setTxDate] = useState(getTodayIso());
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('upi');
  const [remindAfterDays, setRemindAfterDays] = useState<number>(7);
  const [remindOnSalary, setRemindOnSalary] = useState(true);
  const [customRemindDate, setCustomRemindDate] = useState('');
  const [note, setNote] = useState('');
  const [logTransaction, setLogTransaction] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api
      .getFriends()
      .then((res) => {
        if (active) setItems(res.items);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load friend entries');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  function openCreate(defaultDir: FriendIouDirection = 'lent') {
    setDirection(defaultDir);
    setFriendName('');
    setAmountInput('');
    setTxDate(getTodayIso());
    setPaymentMode('upi');
    setRemindAfterDays(7);
    setRemindOnSalary(true);
    setCustomRemindDate('');
    setNote('');
    setLogTransaction(true);
    setFormError('');
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const trimmedName = friendName.trim();
    if (trimmedName.length < 2) {
      setFormError('Friend name must be at least 2 characters.');
      return;
    }
    const amountPaise = parseRupeesToPaise(amountInput);
    if (!amountPaise) {
      setFormError('Enter a valid amount greater than ₹0.');
      return;
    }

    setSaving(true);
    try {
      await api.createFriend({
        direction,
        friendName: trimmedName,
        amountPaise,
        txDate,
        paymentMode,
        remindAfterDays: direction === 'lent' && !customRemindDate ? remindAfterDays : null,
        remindOnSalary: direction === 'borrowed' ? remindOnSalary : false,
        remindDate: customRemindDate || null,
        note: note.trim(),
        logTransaction,
      });
      setModalOpen(false);
      setTab(direction);
      onChanged();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save entry');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleSettle(item: FriendIou) {
    try {
      if (item.isSettled) {
        await api.unsettleFriend(item.id);
      } else {
        await api.settleFriend(item.id);
      }
      onChanged();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to update status');
    }
  }

  async function handleDelete(item: FriendIou) {
    try {
      await api.deleteFriend(item.id);
      onChanged();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete entry');
    }
  }

  const lentActive = items.filter((i) => !i.isSettled && i.direction === 'lent');
  const borrowedActive = items.filter((i) => !i.isSettled && i.direction === 'borrowed');
  const settledItems = items.filter((i) => i.isSettled);

  const totalToCollectPaise = lentActive.reduce((s, i) => s + i.amountPaise, 0);
  const totalToPayPaise = borrowedActive.reduce((s, i) => s + i.amountPaise, 0);

  const visibleItems =
    tab === 'lent' ? lentActive : tab === 'borrowed' ? borrowedActive : settledItems;

  return (
    <div className="page-content">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
            Lend & Borrow Reminders
          </div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Friends & IOUs</h1>
        </div>
        <button type="button" className="btn btn-primary" style={{ padding: '9px 14px' }} onClick={() => openCreate('lent')}>
          <Plus size={16} /> Add
        </button>
      </div>

      {/* Summary Hero Card */}
      <div
        className="card"
        style={{
          padding: 16,
          background: 'linear-gradient(135deg, #4f46e5 0%, #0284c7 100%)',
          color: '#ffffff',
          border: 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, opacity: 0.9, fontWeight: 600 }}>
          <Users size={15} />
          <span>Friends Balance Summary</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 10 }}>
          <div style={{ background: 'rgba(255,255,255,0.16)', borderRadius: 12, padding: '10px 12px' }}>
            <div style={{ fontSize: 11, opacity: 0.9, display: 'flex', alignItems: 'center', gap: 4 }}>
              <ArrowUpRight size={13} /> To Collect ({lentActive.length})
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, marginTop: 2 }}>{formatINR(totalToCollectPaise)}</div>
          </div>
          <div style={{ background: 'rgba(255,255,255,0.16)', borderRadius: 12, padding: '10px 12px' }}>
            <div style={{ fontSize: 11, opacity: 0.9, display: 'flex', alignItems: 'center', gap: 4 }}>
              <ArrowDownLeft size={13} /> To Pay Back ({borrowedActive.length})
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, marginTop: 2 }}>{formatINR(totalToPayPaise)}</div>
          </div>
        </div>
      </div>

      {/* Tabs */}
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
        {([
          ['lent', `Lent (${lentActive.length})`],
          ['borrowed', `Borrowed (${borrowedActive.length})`],
          ['settled', `Settled (${settledItems.length})`],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            style={{
              padding: '8px 6px',
              borderRadius: 9,
              border: 'none',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              background: tab === key ? 'var(--surface)' : 'transparent',
              color: tab === key ? 'var(--primary)' : 'var(--text-secondary)',
              boxShadow: tab === key ? 'var(--shadow-sm)' : 'none',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <CardsSkeleton count={3} />
      ) : error ? (
        <div style={{ padding: 20, textAlign: 'center', color: 'var(--expense)', fontSize: 14 }}>
          {error}
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="card" style={{ padding: '28px 18px', textAlign: 'center' }}>
          <div style={{ fontSize: 15, fontWeight: 700 }}>
            {tab === 'lent'
              ? 'No money lent to friends'
              : tab === 'borrowed'
                ? 'No money borrowed from friends'
                : 'No settled entries yet'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4, marginBottom: 14 }}>
            {tab === 'borrowed'
              ? 'Log money you borrowed and get a reminder on your salary date to pay it back.'
              : 'Track money sent to friends and get a sound reminder after a few days.'}
          </div>
          {tab !== 'settled' && (
            <button type="button" className="btn btn-primary" onClick={() => openCreate(tab === 'borrowed' ? 'borrowed' : 'lent')}>
              <Plus size={15} /> {tab === 'borrowed' ? 'Add Borrowed' : 'Add Lent'}
            </button>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {visibleItems.map((item) => {
            const isLent = item.direction === 'lent';
            return (
              <div key={item.id} className="card" style={{ padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                  <div>
                    <div style={{ fontSize: 15, fontWeight: 700 }}>
                      {isLent ? `Lent to ${item.friendName}` : `Borrowed from ${item.friendName}`}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                      {item.txDate} · {item.paymentMode.toUpperCase()}
                      {item.note ? ` · ${item.note}` : ''}
                    </div>
                  </div>
                  <div
                    style={{
                      fontSize: 16,
                      fontWeight: 800,
                      color: isLent ? 'var(--income)' : 'var(--expense)',
                    }}
                  >
                    {formatINR(item.amountPaise)}
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 8,
                    marginTop: 10,
                    paddingTop: 10,
                    borderTop: '1px solid var(--border)',
                  }}
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '4px 9px',
                      borderRadius: 999,
                      background: item.isSettled ? 'var(--income-soft)' : 'var(--amber-soft)',
                      color: item.isSettled ? 'var(--income)' : '#92400e',
                    }}
                  >
                    <Bell size={11} />
                    {item.isSettled
                      ? 'Settled'
                      : item.remindOnSalary
                        ? user.salaryDay
                          ? `Remind on Salary Day (${user.salaryDay})`
                          : item.remindDate
                            ? `Remind on ${item.remindDate}`
                            : 'Remind on Salary Day'
                        : item.remindDate
                          ? `Remind on ${item.remindDate}`
                          : 'No reminder'}
                  </span>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className={`chip ${item.isSettled ? '' : 'active'}`}
                      style={{ padding: '5px 10px', fontSize: 11 }}
                      onClick={() => handleToggleSettle(item)}
                    >
                      {item.isSettled ? (
                        <>
                          <RotateCcw size={12} /> Reopen
                        </>
                      ) : (
                        <>
                          <CheckCircle2 size={12} /> {isLent ? 'Got Paid' : 'Paid Back'}
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item)}
                      aria-label={`Delete ${item.friendName}`}
                      style={{
                        border: 'none',
                        background: 'var(--expense-soft)',
                        color: 'var(--expense)',
                        width: 28,
                        height: 28,
                        borderRadius: 8,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Modal */}
      {modalOpen && (
        <div className="sheet-backdrop" onClick={() => setModalOpen(false)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Friend Lend / Borrow</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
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
                }}
              >
                <X size={16} />
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 6,
                padding: 4,
                background: 'var(--surface-muted)',
                borderRadius: 12,
                marginBottom: 12,
              }}
            >
              {([
                ['lent', 'I Lent (Collect)'],
                ['borrowed', 'I Borrowed (Pay)'],
              ] as [FriendIouDirection, string][]).map(([d, label]) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDirection(d)}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 9,
                    border: 'none',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: direction === d ? 'var(--surface)' : 'transparent',
                    color:
                      direction === d
                        ? d === 'lent'
                          ? 'var(--income)'
                          : 'var(--expense)'
                        : 'var(--text-secondary)',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                type="text"
                className="input-field"
                placeholder="Friend's Name"
                value={friendName}
                onChange={(e) => setFriendName(e.target.value)}
                maxLength={50}
                autoFocus
              />

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <input
                  type="text"
                  inputMode="decimal"
                  className="input-field"
                  placeholder="Amount (₹)"
                  value={amountInput}
                  onChange={(e) => {
                    if (/^\d*\.?\d{0,2}$/.test(e.target.value)) setAmountInput(e.target.value);
                  }}
                />
                <input
                  type="date"
                  className="input-field"
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                {PAYMENT_MODES.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setPaymentMode(m.value)}
                    style={{
                      padding: '7px 4px',
                      borderRadius: 9,
                      border: paymentMode === m.value ? '1.5px solid var(--primary)' : '1px solid var(--border)',
                      background: paymentMode === m.value ? 'var(--primary-soft)' : 'var(--surface)',
                      color: paymentMode === m.value ? 'var(--primary)' : 'var(--text-secondary)',
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {m.shortLabel}
                  </button>
                ))}
              </div>

              {direction === 'lent' ? (
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>
                    Remind me to collect after:
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {[3, 7, 15, 30].map((days) => (
                      <button
                        key={days}
                        type="button"
                        className={`chip ${!customRemindDate && remindAfterDays === days ? 'active' : ''}`}
                        style={{ padding: '5px 10px', fontSize: 11 }}
                        onClick={() => {
                          setCustomRemindDate('');
                          setRemindAfterDays(days);
                        }}
                      >
                        {days} days
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '9px 12px',
                    borderRadius: 12,
                    background: 'var(--amber-soft)',
                    fontSize: 12,
                    fontWeight: 600,
                    color: '#92400e',
                    cursor: 'pointer',
                  }}
                >
                  <span>
                    Remind me on Salary Date
                    {user.salaryDay ? ` (Day ${user.salaryDay})` : ' (set in Settings)'}
                  </span>
                  <input
                    type="checkbox"
                    checked={remindOnSalary}
                    onChange={(e) => setRemindOnSalary(e.target.checked)}
                    style={{ width: 16, height: 16, accentColor: 'var(--amber)' }}
                  />
                </label>
              )}

              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 4 }}>
                  Or pick custom reminder date (optional)
                </label>
                <input
                  type="date"
                  className="input-field"
                  value={customRemindDate}
                  onChange={(e) => setCustomRemindDate(e.target.value)}
                />
              </div>

              <input
                type="text"
                className="input-field"
                placeholder="Note (optional)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={120}
              />

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 12px',
                  borderRadius: 12,
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <span>Also record in Transactions</span>
                <input
                  type="checkbox"
                  checked={logTransaction}
                  onChange={(e) => setLogTransaction(e.target.checked)}
                  style={{ width: 16, height: 16, accentColor: 'var(--primary)' }}
                />
              </label>

              {formError && <div className="field-error">{formError}</div>}

              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save Entry'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
