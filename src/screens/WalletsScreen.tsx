import { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Landmark,
  Pencil,
  Plus,
  Trash2,
  Wallet as WalletIcon,
  X,
} from 'lucide-react';
import type { WalletItem, WalletKind, WalletTransfer } from '../types';
import { api } from '../services/api';
import {
  formatINR,
  getTodayIso,
  paiseToRupeesInput,
  parseRupeesToPaise,
} from '../utils/format';
import { CardsSkeleton } from '../components/Skeleton';

interface WalletsScreenProps {
  refreshKey: number;
  onChanged: () => void;
}

export function WalletsScreen({ refreshKey, onChanged }: WalletsScreenProps) {
  const [wallets, setWallets] = useState<WalletItem[]>([]);
  const [transfers, setTransfers] = useState<WalletTransfer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Edit / Create Wallet Modal
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [editingWallet, setEditingWallet] = useState<WalletItem | null>(null);
  const [walletName, setWalletName] = useState('');
  const [walletKind, setWalletKind] = useState<WalletKind>('other');
  const [walletBalanceInput, setWalletBalanceInput] = useState('');
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletErr, setWalletErr] = useState('');

  // Move Funds (Withdraw / Deposit / Transfer) Modal
  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [moveAction, setMoveAction] = useState<'withdraw' | 'deposit' | 'transfer'>('withdraw');
  const [fromWalletId, setFromWalletId] = useState<number | ''>('');
  const [toWalletId, setToWalletId] = useState<number | ''>('');
  const [moveAmountInput, setMoveAmountInput] = useState('');
  const [moveDate, setMoveDate] = useState(getTodayIso());
  const [moveNote, setMoveNote] = useState('');
  const [moveBusy, setMoveBusy] = useState(false);
  const [moveErr, setMoveErr] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api
      .getWallets()
      .then((res) => {
        if (!active) return;
        setWallets(res.wallets);
        setTransfers(res.transfers);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load cash & wallets');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const bankWallet = wallets.find((w) => w.kind === 'bank') ?? wallets[0] ?? null;
  const cashWallet = wallets.find((w) => w.kind === 'cash') ?? wallets[1] ?? null;

  function openMove(action: 'withdraw' | 'deposit' | 'transfer') {
    setMoveAction(action);
    setMoveAmountInput('');
    setMoveDate(getTodayIso());
    setMoveNote('');
    setMoveErr('');
    if (action === 'withdraw') {
      setFromWalletId(bankWallet ? bankWallet.id : '');
      setToWalletId(cashWallet ? cashWallet.id : '');
    } else if (action === 'deposit') {
      setFromWalletId(cashWallet ? cashWallet.id : '');
      setToWalletId(bankWallet ? bankWallet.id : '');
    } else {
      setFromWalletId(bankWallet ? bankWallet.id : '');
      setToWalletId(cashWallet ? cashWallet.id : '');
    }
    setMoveModalOpen(true);
  }

  function openCreateWallet() {
    setEditingWallet(null);
    setWalletName('');
    setWalletKind('other');
    setWalletBalanceInput('0');
    setWalletErr('');
    setWalletModalOpen(true);
  }

  function openEditWallet(w: WalletItem) {
    setEditingWallet(w);
    setWalletName(w.name);
    setWalletKind(w.kind);
    setWalletBalanceInput(w.balancePaise > 0 ? paiseToRupeesInput(w.balancePaise) : '0');
    setWalletErr('');
    setWalletModalOpen(true);
  }

  async function handleSaveWallet(e: React.FormEvent) {
    e.preventDefault();
    setWalletErr('');
    const trimmed = walletName.trim();
    if (trimmed.length < 2) {
      setWalletErr('Name must be at least 2 characters.');
      return;
    }

    let balancePaise = 0;
    if (walletBalanceInput.trim() && walletBalanceInput.trim() !== '0') {
      const parsed = parseRupeesToPaise(walletBalanceInput);
      if (!parsed) {
        setWalletErr('Enter a valid balance (0 or greater).');
        return;
      }
      balancePaise = parsed;
    }

    setWalletBusy(true);
    try {
      if (editingWallet) {
        await api.updateWallet(editingWallet.id, { name: trimmed, balancePaise });
      } else {
        await api.createWallet({ name: trimmed, kind: walletKind, balancePaise });
      }
      setWalletModalOpen(false);
      onChanged();
    } catch (err) {
      setWalletErr(err instanceof Error ? err.message : 'Failed to save wallet');
    } finally {
      setWalletBusy(false);
    }
  }

  async function handleDeleteWallet(w: WalletItem) {
    if (w.isDefault) return;
    try {
      await api.deleteWallet(w.id);
      onChanged();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete wallet');
    }
  }

  async function handleMoveSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMoveErr('');
    const amountPaise = parseRupeesToPaise(moveAmountInput);
    if (!amountPaise) {
      setMoveErr('Enter a valid amount greater than ₹0.');
      return;
    }
    if (!fromWalletId && !toWalletId) {
      setMoveErr('Select at least one wallet.');
      return;
    }
    if (fromWalletId && toWalletId && fromWalletId === toWalletId) {
      setMoveErr('Source and destination must be different.');
      return;
    }

    setMoveBusy(true);
    try {
      await api.moveWalletFunds({
        action: moveAction,
        fromWalletId: fromWalletId ? Number(fromWalletId) : null,
        toWalletId: toWalletId ? Number(toWalletId) : null,
        amountPaise,
        txDate: moveDate,
        note: moveNote.trim(),
      });
      setMoveModalOpen(false);
      onChanged();
    } catch (err) {
      setMoveErr(err instanceof Error ? err.message : 'Failed to move funds');
    } finally {
      setMoveBusy(false);
    }
  }

  const totalPaise = wallets.reduce((s, w) => s + w.balancePaise, 0);

  return (
    <div className="page-content">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
            Account & Purse Balance
          </div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Cash & Wallets</h1>
        </div>
        <button type="button" className="btn btn-primary" style={{ padding: '9px 14px' }} onClick={openCreateWallet}>
          <Plus size={16} /> Wallet
        </button>
      </div>

      {/* Total Balance Hero Card */}
      <div
        className="card"
        style={{
          padding: 16,
          background: 'linear-gradient(135deg, #0f766e 0%, #0284c7 100%)',
          color: '#ffffff',
          border: 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, opacity: 0.9, fontWeight: 600 }}>
          <WalletIcon size={15} />
          <span>Total Available Money</span>
        </div>
        <div style={{ fontSize: 30, fontWeight: 800, marginTop: 6 }}>
          {formatINR(totalPaise)}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 12 }}>
          <button
            type="button"
            onClick={() => openMove('withdraw')}
            style={{
              border: 'none',
              borderRadius: 12,
              background: 'rgba(255,255,255,0.2)',
              color: '#ffffff',
              padding: '9px 10px',
              fontSize: 12,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              cursor: 'pointer',
            }}
          >
            <ArrowUpRight size={14} /> Withdraw to Purse
          </button>
          <button
            type="button"
            onClick={() => openMove('deposit')}
            style={{
              border: 'none',
              borderRadius: 12,
              background: 'rgba(255,255,255,0.2)',
              color: '#ffffff',
              padding: '9px 10px',
              fontSize: 12,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              cursor: 'pointer',
            }}
          >
            <ArrowDownLeft size={14} /> Deposit to Bank
          </button>
        </div>
      </div>

      {loading ? (
        <CardsSkeleton count={3} />
      ) : error ? (
        <div style={{ padding: 20, textAlign: 'center', color: 'var(--expense)', fontSize: 14 }}>
          {error}
        </div>
      ) : (
        <>
          {/* Wallet Cards */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {wallets.map((w) => {
              const isBank = w.kind === 'bank';
              const isCash = w.kind === 'cash';
              return (
                <div key={w.id} className="card" style={{ padding: 14, display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 12,
                      background: isBank ? 'var(--sky-soft)' : isCash ? '#ecfdf5' : 'var(--violet-soft)',
                      color: isBank ? 'var(--sky)' : isCash ? 'var(--income)' : 'var(--violet)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {isBank ? <Landmark size={18} /> : <WalletIcon size={18} />}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 700 }}>{w.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'capitalize' }}>
                      {w.kind} balance
                    </div>
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--text)' }}>
                      {formatINR(w.balancePaise)}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 5, marginTop: 4 }}>
                      <button
                        type="button"
                        className="chip"
                        style={{ padding: '3px 9px', fontSize: 11 }}
                        onClick={() => openEditWallet(w)}
                      >
                        <Pencil size={11} /> Edit
                      </button>
                      {!w.isDefault && (
                        <button
                          type="button"
                          onClick={() => handleDeleteWallet(w)}
                          aria-label={`Delete ${w.name}`}
                          style={{
                            border: 'none',
                            background: 'var(--expense-soft)',
                            color: 'var(--expense)',
                            width: 26,
                            height: 26,
                            borderRadius: 8,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                          }}
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => openMove('transfer')}
            style={{ width: '100%' }}
          >
            <ArrowLeftRight size={16} />
            Custom Transfer / External Top-up
          </button>

          {/* Transfer History */}
          {transfers.length > 0 && (
            <div className="card" style={{ overflow: 'hidden' }}>
              <div style={{ padding: '11px 14px', borderBottom: '1px solid var(--border)', fontSize: 13, fontWeight: 700 }}>
                Recent Cash Movements ({transfers.length})
              </div>
              {transfers.map((tr) => (
                <div
                  key={tr.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '10px 14px',
                    borderBottom: '1px solid var(--border)',
                    fontSize: 12,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700 }}>
                      {tr.fromWalletName && tr.toWalletName
                        ? `${tr.fromWalletName} → ${tr.toWalletName}`
                        : tr.toWalletName
                          ? `Added to ${tr.toWalletName}`
                          : `Taken from ${tr.fromWalletName ?? 'Wallet'}`}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                      {tr.txDate} · {tr.action}
                      {tr.note ? ` · ${tr.note}` : ''}
                    </div>
                  </div>
                  <div style={{ fontWeight: 800, color: 'var(--primary)', flexShrink: 0 }}>
                    {formatINR(tr.amountPaise)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* Edit / Create Wallet Modal */}
      {walletModalOpen && (
        <div className="sheet-backdrop" onClick={() => setWalletModalOpen(false)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
                {editingWallet ? `Edit ${editingWallet.name}` : 'New Wallet / Account'}
              </h2>
              <button
                type="button"
                onClick={() => setWalletModalOpen(false)}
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
            <form onSubmit={handleSaveWallet} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                type="text"
                className="input-field"
                placeholder="Wallet Name (e.g. HDFC Bank, Purse)"
                value={walletName}
                onChange={(e) => setWalletName(e.target.value)}
                maxLength={40}
              />
              {!editingWallet && (
                <select
                  className="input-field"
                  value={walletKind}
                  onChange={(e) => setWalletKind(e.target.value as WalletKind)}
                >
                  <option value="bank">Bank Account</option>
                  <option value="cash">Cash / Purse</option>
                  <option value="card">Card</option>
                  <option value="other">Other</option>
                </select>
              )}
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                  Current Balance (₹)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  className="input-field"
                  placeholder="0"
                  value={walletBalanceInput}
                  onChange={(e) => {
                    if (/^\d*\.?\d{0,2}$/.test(e.target.value)) setWalletBalanceInput(e.target.value);
                  }}
                  autoFocus
                />
              </div>
              {walletErr && <div className="field-error">{walletErr}</div>}
              <button type="submit" className="btn btn-primary" disabled={walletBusy}>
                {walletBusy ? 'Saving...' : 'Save Wallet'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Move / Withdraw / Deposit Modal */}
      {moveModalOpen && (
        <div className="sheet-backdrop" onClick={() => setMoveModalOpen(false)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
                {moveAction === 'withdraw'
                  ? 'Withdraw (Account → Purse)'
                  : moveAction === 'deposit'
                    ? 'Deposit (Purse → Account)'
                    : 'Move / Top-up Money'}
              </h2>
              <button
                type="button"
                onClick={() => setMoveModalOpen(false)}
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
            <form onSubmit={handleMoveSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                  From (Source)
                </label>
                <select
                  className="input-field"
                  value={fromWalletId}
                  onChange={(e) => setFromWalletId(e.target.value ? Number(e.target.value) : '')}
                >
                  <option value="">External (New Cash / Income)</option>
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({formatINR(w.balancePaise)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                  To (Destination)
                </label>
                <select
                  className="input-field"
                  value={toWalletId}
                  onChange={(e) => setToWalletId(e.target.value ? Number(e.target.value) : '')}
                >
                  <option value="">External (Cash Out)</option>
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({formatINR(w.balancePaise)})
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <input
                  type="text"
                  inputMode="decimal"
                  className="input-field"
                  placeholder="Amount (₹)"
                  value={moveAmountInput}
                  onChange={(e) => {
                    if (/^\d*\.?\d{0,2}$/.test(e.target.value)) setMoveAmountInput(e.target.value);
                  }}
                  autoFocus
                />
                <input
                  type="date"
                  className="input-field"
                  value={moveDate}
                  onChange={(e) => setMoveDate(e.target.value)}
                />
              </div>
              <input
                type="text"
                className="input-field"
                placeholder="Note (optional, e.g., ATM withdrawal)"
                value={moveNote}
                onChange={(e) => setMoveNote(e.target.value)}
                maxLength={120}
              />
              {moveErr && <div className="field-error">{moveErr}</div>}
              <button type="submit" className="btn btn-primary" disabled={moveBusy}>
                {moveBusy ? 'Updating...' : 'Confirm'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
