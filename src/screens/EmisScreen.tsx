import { useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { EmiItem, PaymentMode } from '../types';
import { api } from '../services/api';
import {
  formatINR,
  getCurrentMonthKey,
  getTodayIso,
  paiseToRupeesInput,
  parseRupeesToPaise,
  PAYMENT_MODES,
} from '../utils/format';

interface EmisScreenProps {
  refreshKey: number;
  onChanged: () => void;
}

function formatDayOrdinal(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

function scrollOnFocus(e: React.FocusEvent<HTMLInputElement | HTMLSelectElement>) {
  const el = e.currentTarget;
  setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 180);
}

export function EmisScreen({ refreshKey, onChanged }: EmisScreenProps) {
  const currentMonth = getCurrentMonthKey();
  const [emis, setEmis] = useState<EmiItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EmiItem | null>(null);

  const [title, setTitle] = useState('');
  const [lender, setLender] = useState('');
  const [emiInput, setEmiInput] = useState('');
  const [principalInput, setPrincipalInput] = useState('');
  const [interestInput, setInterestInput] = useState('');
  const [tenureInput, setTenureInput] = useState('12');
  const [paidInput, setPaidInput] = useState('0');
  const [dueDayInput, setDueDayInput] = useState('5');
  const [startDate, setStartDate] = useState(getTodayIso());
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [reminderDaysBefore, setReminderDaysBefore] = useState(1);

  const [saving, setSaving] = useState(false);
  const [paySheetItem, setPaySheetItem] = useState<EmiItem | null>(null);
  const [payDate, setPayDate] = useState(getTodayIso());
  const [payMode, setPayMode] = useState<PaymentMode>('upi');
  const [payError, setPayError] = useState('');
  const [payBusy, setPayBusy] = useState(false);
  const [formErrors, setFormErrors] = useState<{
    title?: string;
    emi?: string;
    tenure?: string;
    paid?: string;
    dueDay?: string;
    startDate?: string;
    principal?: string;
    interest?: string;
    form?: string;
  }>({});

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    api
      .getEmis()
      .then((list) => {
        if (active) setEmis(list);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load EMIs');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshKey]);

  function openCreate() {
    setEditing(null);
    setTitle('');
    setLender('');
    setEmiInput('');
    setPrincipalInput('');
    setInterestInput('');
    setTenureInput('12');
    setPaidInput('0');
    setDueDayInput('5');
    setStartDate(getTodayIso());
    setReminderEnabled(true);
    setReminderDaysBefore(1);
    setFormErrors({});
    setModalOpen(true);
  }

  function openEdit(item: EmiItem) {
    setEditing(item);
    setTitle(item.title);
    setLender(item.lender);
    setEmiInput(paiseToRupeesInput(item.emiAmountPaise));
    setPrincipalInput(paiseToRupeesInput(item.principalPaise));
    setInterestInput(item.interestRate > 0 ? String(item.interestRate) : '');
    setTenureInput(String(item.tenureMonths));
    setPaidInput(String(item.paidMonths));
    setDueDayInput(String(item.dueDay));
    setStartDate(item.startDate);
    setReminderEnabled(item.reminderEnabled);
    setReminderDaysBefore(item.reminderDaysBefore);
    setFormErrors({});
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const errs: typeof formErrors = {};

    const trimmedTitle = title.trim();
    if (!trimmedTitle) errs.title = 'EMI name is required.';
    else if (trimmedTitle.length < 2) errs.title = 'EMI name must be at least 2 characters.';

    const emiPaise = parseRupeesToPaise(emiInput);
    if (!emiPaise) errs.emi = 'Enter a valid monthly EMI amount greater than ₹0.';

    const tenure = Number(tenureInput);
    if (!Number.isInteger(tenure) || tenure < 1 || tenure > 600) {
      errs.tenure = 'Tenure must be between 1 and 600 months.';
    }

    const paid = Number(paidInput === '' ? 0 : paidInput);
    if (!Number.isInteger(paid) || paid < 0 || (Number.isInteger(tenure) && paid > tenure)) {
      errs.paid = `Paid months must be between 0 and ${Number.isInteger(tenure) ? tenure : 'tenure'}.`;
    }

    const dueDay = Number(dueDayInput);
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
      errs.dueDay = 'Due day must be between 1 and 31.';
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      errs.startDate = 'Select a valid start date.';
    }

    let principalPaise: number | null = null;
    if (principalInput.trim()) {
      const p = parseRupeesToPaise(principalInput);
      if (!p) errs.principal = 'Enter a valid loan amount greater than ₹0 or leave blank.';
      else principalPaise = p;
    }

    let interestRate = 0;
    if (interestInput.trim()) {
      const rate = Number(interestInput);
      if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
        errs.interest = 'Interest rate must be between 0 and 100%.';
      } else {
        interestRate = rate;
      }
    }

    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }

    setSaving(true);
    setFormErrors({});
    try {
      const payload = {
        title: trimmedTitle,
        lender: lender.trim(),
        emiAmountPaise: emiPaise!,
        principalPaise,
        interestRate,
        tenureMonths: tenure,
        paidMonths: paid,
        dueDay,
        startDate,
        reminderEnabled,
        reminderDaysBefore,
      };
      if (editing) {
        await api.updateEmi(editing.id, payload);
      } else {
        await api.createEmi(payload);
      }
      setModalOpen(false);
      onChanged();
    } catch (err) {
      setFormErrors({ form: err instanceof Error ? err.message : 'Failed to save EMI' });
    } finally {
      setSaving(false);
    }
  }

  function openPaySheet(item: EmiItem) {
    setPaySheetItem(item);
    setPayDate(getTodayIso());
    setPayMode('upi');
    setPayError('');
  }

  function getDueDateInCurrentMonth(dueDay: number): string {
    const [y, m] = currentMonth.split('-').map(Number);
    const maxDay = new Date(y, m, 0).getDate();
    const clamped = Math.min(dueDay, maxDay);
    return `${currentMonth}-${String(clamped).padStart(2, '0')}`;
  }

  async function handleConfirmPay(e: React.FormEvent) {
    e.preventDefault();
    if (!paySheetItem) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(payDate)) {
      setPayError('Please choose a valid payment date.');
      return;
    }
    setPayBusy(true);
    setPayError('');
    try {
      await api.markEmiPaid(paySheetItem.id, {
        month: currentMonth,
        date: payDate,
        paymentMode: payMode,
      });
      setPaySheetItem(null);
      onChanged();
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Failed to record EMI payment');
    } finally {
      setPayBusy(false);
    }
  }

  async function handleUnmarkPaid(item: EmiItem) {
    setBusyId(item.id);
    try {
      await api.unmarkEmiPaid(item.id, currentMonth);
      onChanged();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to undo EMI payment');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(item: EmiItem) {
    setBusyId(item.id);
    try {
      await api.deleteEmi(item.id);
      onChanged();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete EMI');
    } finally {
      setBusyId(null);
    }
  }

  const activeEmis = emis.filter((e) => e.isActive);
  const completedEmis = emis.filter((e) => !e.isActive);
  const totalMonthlyEmiPaise = activeEmis.reduce((sum, e) => sum + e.emiAmountPaise, 0);
  const totalOutstandingPaise = activeEmis.reduce((sum, e) => sum + e.outstandingBalancePaise, 0);

  return (
    <div className="page-content">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
            Monthly Commitments
          </div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>EMI Options</h1>
        </div>
        <button type="button" className="btn btn-primary" style={{ padding: '9px 14px' }} onClick={openCreate}>
          <Plus size={16} /> Add EMI
        </button>
      </div>

      {/* Summary Card */}
      <div
        className="card"
        style={{
          padding: 16,
          background: 'linear-gradient(135deg, #0f766e 0%, #115e59 100%)',
          color: '#ffffff',
          border: 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, opacity: 0.9, fontWeight: 600 }}>
          <CreditCard size={15} />
          <span>Total Monthly EMIs ({activeEmis.length} active)</span>
        </div>
        <div style={{ fontSize: 30, fontWeight: 800, marginTop: 6 }}>
          {formatINR(totalMonthlyEmiPaise)}
          <span style={{ fontSize: 13, fontWeight: 500, opacity: 0.85 }}> / month</span>
        </div>
        <div style={{ fontSize: 12, opacity: 0.9, marginTop: 8 }}>
          Total Outstanding Balance: <strong>{formatINR(totalOutstandingPaise)}</strong>
        </div>
      </div>

      {loading ? (
        <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', fontSize: 14 }}>
          Loading EMIs...
        </div>
      ) : error ? (
        <div style={{ padding: 20, textAlign: 'center', color: 'var(--expense)', fontSize: 14 }}>
          {error}
        </div>
      ) : emis.length === 0 ? (
        <div className="card" style={{ padding: '32px 20px', textAlign: 'center' }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>
            No monthly EMIs added yet
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4, marginBottom: 14 }}>
            Set your monthly loan due date and reminder schedule so upcoming payments appear on your dashboard.
          </div>
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} /> Add First EMI
          </button>
        </div>
      ) : (
        <>
          {activeEmis.map((item) => {
            const paidThisMonth = item.lastPaidMonth === currentMonth;
            return (
              <div key={item.id} className="card" style={{ padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 16, fontWeight: 700 }}>{item.title}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                      {item.lender ? `${item.lender} • ` : ''}
                      Due {formatDayOrdinal(item.dueDay)} monthly
                      {item.interestRate > 0 ? ` • ${item.interestRate}% p.a.` : ''}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--expense)' }}>
                      {formatINR(item.emiAmountPaise)}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>per month</div>
                  </div>
                </div>

                {/* Progress Bar */}
                <div style={{ marginTop: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-secondary)', marginBottom: 5 }}>
                    <span>
                      {item.paidMonths} / {item.tenureMonths} months paid ({item.progressPct}%)
                    </span>
                    <span>Left: {formatINR(item.outstandingBalancePaise)}</span>
                  </div>
                  <div style={{ height: 7, borderRadius: 999, background: 'var(--surface-muted)', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${item.progressPct}%`,
                        height: '100%',
                        borderRadius: 999,
                        background: 'var(--primary)',
                      }}
                    />
                  </div>
                </div>

                {/* Reminder Schedule Badge + Actions */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 8,
                    marginTop: 12,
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
                      background: item.reminderEnabled ? 'var(--primary-soft)' : 'var(--surface-muted)',
                      color: item.reminderEnabled ? 'var(--primary)' : 'var(--text-muted)',
                    }}
                  >
                    {item.reminderEnabled ? <Bell size={12} /> : <BellOff size={12} />}
                    {item.reminderEnabled
                      ? item.reminderDaysBefore === 0
                        ? `Notify on ${formatDayOrdinal(item.dueDay)}`
                        : `Notify ${item.reminderDaysBefore}d before (${formatDayOrdinal(item.dueDay)})`
                      : 'Reminder off'}
                  </span>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    {paidThisMonth ? (
                      <>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontSize: 11,
                            fontWeight: 700,
                            padding: '5px 10px',
                            borderRadius: 999,
                            background: 'var(--income-soft)',
                            color: 'var(--income)',
                          }}
                        >
                          <CheckCircle2 size={13} /> Paid this month
                        </span>
                        {!item.expenseLoggedForLastPaidMonth && (
                          <button
                            type="button"
                            className="chip active"
                            style={{ padding: '5px 10px', fontSize: 11 }}
                            disabled={busyId === item.id}
                            onClick={() => openPaySheet(item)}
                          >
                            + Add to Expenses
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleUnmarkPaid(item)}
                          disabled={busyId === item.id}
                          title="Undo paid for this month"
                          aria-label={`Undo ${item.title} paid status`}
                          style={{
                            border: 'none',
                            background: 'var(--surface-muted)',
                            width: 30,
                            height: 30,
                            borderRadius: 8,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          <RotateCcw size={13} />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="chip active"
                        style={{ padding: '5px 10px', fontSize: 12 }}
                        disabled={busyId === item.id}
                        onClick={() => openPaySheet(item)}
                      >
                        <CheckCircle2 size={13} /> Mark Paid
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => openEdit(item)}
                      aria-label={`Edit ${item.title}`}
                      style={{
                        border: 'none',
                        background: 'var(--surface-muted)',
                        width: 30,
                        height: 30,
                        borderRadius: 8,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <Pencil size={13} />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(item)}
                      disabled={busyId === item.id}
                      aria-label={`Delete ${item.title}`}
                      style={{
                        border: 'none',
                        background: 'var(--expense-soft)',
                        width: 30,
                        height: 30,
                        borderRadius: 8,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        color: 'var(--expense)',
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {completedEmis.length > 0 && (
            <div className="card" style={{ padding: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 8 }}>
                Completed Loans ({completedEmis.length})
              </div>
              {completedEmis.map((item) => (
                <div
                  key={item.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 0',
                    borderTop: '1px solid var(--border)',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600 }}>{item.title}</div>
                    <div style={{ fontSize: 11, color: 'var(--income)' }}>
                      {item.tenureMonths}/{item.tenureMonths} paid • Completed
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    aria-label={`Delete ${item.title}`}
                    style={{
                      border: 'none',
                      background: 'var(--expense-soft)',
                      width: 30,
                      height: 30,
                      borderRadius: 8,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      color: 'var(--expense)',
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* Create / Edit EMI Modal */}
      {modalOpen && (
        <div className="sheet-backdrop" onClick={() => setModalOpen(false)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 14,
              }}
            >
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
                {editing ? 'Edit EMI Option' : 'Add Monthly EMI'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close"
                style={{
                  border: 'none',
                  background: 'var(--surface-muted)',
                  width: 32,
                  height: 32,
                  borderRadius: 999,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSave} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                  EMI Name
                </label>
                <input
                  type="text"
                  onFocus={scrollOnFocus}
                  className={`input-field ${formErrors.title ? 'input-error' : ''}`}
                  placeholder="e.g., Car Loan, Bike EMI, Phone EMI"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (formErrors.title) setFormErrors((p) => ({ ...p, title: undefined }));
                  }}
                  maxLength={50}
                />
                {formErrors.title && <div className="field-error">{formErrors.title}</div>}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                    Monthly EMI (₹)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    onFocus={scrollOnFocus}
                    className={`input-field ${formErrors.emi ? 'input-error' : ''}`}
                    placeholder="e.g., 8500"
                    value={emiInput}
                    onChange={(e) => {
                      if (/^\d*\.?\d{0,2}$/.test(e.target.value)) {
                        setEmiInput(e.target.value);
                        if (formErrors.emi) setFormErrors((p) => ({ ...p, emi: undefined }));
                      }
                    }}
                  />
                  {formErrors.emi && <div className="field-error">{formErrors.emi}</div>}
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                    Monthly Due Day (1–31)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    inputMode="numeric"
                    onFocus={scrollOnFocus}
                    className={`input-field ${formErrors.dueDay ? 'input-error' : ''}`}
                    value={dueDayInput}
                    onChange={(e) => {
                      setDueDayInput(e.target.value);
                      if (formErrors.dueDay) setFormErrors((p) => ({ ...p, dueDay: undefined }));
                    }}
                  />
                  {formErrors.dueDay && <div className="field-error">{formErrors.dueDay}</div>}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                    Total Tenure (Months)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    inputMode="numeric"
                    onFocus={scrollOnFocus}
                    className={`input-field ${formErrors.tenure ? 'input-error' : ''}`}
                    value={tenureInput}
                    onChange={(e) => {
                      setTenureInput(e.target.value);
                      if (formErrors.tenure) setFormErrors((p) => ({ ...p, tenure: undefined }));
                    }}
                  />
                  {formErrors.tenure && <div className="field-error">{formErrors.tenure}</div>}
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                    Months Already Paid
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={600}
                    inputMode="numeric"
                    onFocus={scrollOnFocus}
                    className={`input-field ${formErrors.paid ? 'input-error' : ''}`}
                    value={paidInput}
                    onChange={(e) => {
                      setPaidInput(e.target.value);
                      if (formErrors.paid) setFormErrors((p) => ({ ...p, paid: undefined }));
                    }}
                  />
                  {formErrors.paid && <div className="field-error">{formErrors.paid}</div>}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                    Lender / Bank (Optional)
                  </label>
                  <input
                    type="text"
                    onFocus={scrollOnFocus}
                    className="input-field"
                    placeholder="e.g., HDFC Bank"
                    value={lender}
                    onChange={(e) => setLender(e.target.value)}
                    maxLength={40}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                    Start Date
                  </label>
                  <input
                    type="date"
                    onFocus={scrollOnFocus}
                    className={`input-field ${formErrors.startDate ? 'input-error' : ''}`}
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      if (formErrors.startDate) setFormErrors((p) => ({ ...p, startDate: undefined }));
                    }}
                  />
                  {formErrors.startDate && <div className="field-error">{formErrors.startDate}</div>}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                    Loan Amount (Optional, ₹)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    onFocus={scrollOnFocus}
                    className={`input-field ${formErrors.principal ? 'input-error' : ''}`}
                    placeholder="Auto if blank"
                    value={principalInput}
                    onChange={(e) => {
                      if (/^\d*\.?\d{0,2}$/.test(e.target.value)) {
                        setPrincipalInput(e.target.value);
                        if (formErrors.principal) setFormErrors((p) => ({ ...p, principal: undefined }));
                      }
                    }}
                  />
                  {formErrors.principal && <div className="field-error">{formErrors.principal}</div>}
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                    Interest % p.a. (Optional)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    onFocus={scrollOnFocus}
                    className={`input-field ${formErrors.interest ? 'input-error' : ''}`}
                    placeholder="e.g., 9.5"
                    value={interestInput}
                    onChange={(e) => {
                      if (/^\d*\.?\d{0,2}$/.test(e.target.value)) {
                        setInterestInput(e.target.value);
                        if (formErrors.interest) setFormErrors((p) => ({ ...p, interest: undefined }));
                      }
                    }}
                  />
                  {formErrors.interest && <div className="field-error">{formErrors.interest}</div>}
                </div>
              </div>

              {/* Monthly Due-Date Notification Schedule Option */}
              <div
                style={{
                  padding: 12,
                  borderRadius: 12,
                  background: 'var(--surface-muted)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    <CalendarClock size={16} color="var(--primary)" />
                    Monthly Due-Date Reminder
                  </span>
                  <input
                    type="checkbox"
                    checked={reminderEnabled}
                    onChange={(e) => setReminderEnabled(e.target.checked)}
                  />
                </label>

                {reminderEnabled && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      Reminder timing
                    </span>
                    <select
                      className="input-field"
                      style={{ width: 'auto', padding: '6px 10px', fontSize: 12 }}
                      value={reminderDaysBefore}
                      onChange={(e) => setReminderDaysBefore(Number(e.target.value))}
                    >
                      <option value={0}>On due date ({formatDayOrdinal(Number(dueDayInput) || 5)})</option>
                      <option value={1}>1 day before due date</option>
                      <option value={2}>2 days before due date</option>
                      <option value={3}>3 days before due date</option>
                      <option value={5}>5 days before due date</option>
                    </select>
                  </div>
                )}
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  Saves your preferred reminder schedule for upcoming notifications.
                </div>
              </div>

              {formErrors.form && (
                <div
                  style={{
                    padding: '9px 12px',
                    borderRadius: 10,
                    background: 'var(--expense-soft)',
                    color: 'var(--expense)',
                    fontSize: 13,
                  }}
                >
                  {formErrors.form}
                </div>
              )}

              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving...' : editing ? 'Update EMI' : 'Save Monthly EMI'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Confirm EMI Payment & Log to Expenses Sheet */}
      {paySheetItem && (
        <div className="sheet-backdrop" onClick={() => setPaySheetItem(null)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 14,
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
                  {paySheetItem.lastPaidMonth === currentMonth
                    ? 'Add EMI to Expenses'
                    : 'Mark EMI Paid & Add Expense'}
                </h2>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  {paySheetItem.title} • {formatINR(paySheetItem.emiAmountPaise)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPaySheetItem(null)}
                aria-label="Close"
                style={{
                  border: 'none',
                  background: 'var(--surface-muted)',
                  width: 32,
                  height: 32,
                  borderRadius: 999,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleConfirmPay} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
                  Payment Date
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`chip ${payDate === getTodayIso() ? 'active' : ''}`}
                    onClick={() => setPayDate(getTodayIso())}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    className={`chip ${payDate === getDueDateInCurrentMonth(paySheetItem.dueDay) ? 'active' : ''}`}
                    onClick={() => setPayDate(getDueDateInCurrentMonth(paySheetItem.dueDay))}
                  >
                    Due Date ({formatDayOrdinal(paySheetItem.dueDay)})
                  </button>
                  <input
                    type="date"
                    className="input-field"
                    style={{ width: 'auto', flex: 1, minWidth: 135, padding: '7px 10px' }}
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
                  Payment Mode
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                  {PAYMENT_MODES.map((m) => {
                    const active = payMode === m.value;
                    return (
                      <button
                        key={m.value}
                        type="button"
                        onClick={() => setPayMode(m.value)}
                        style={{
                          padding: '8px 6px',
                          borderRadius: 10,
                          border: active ? '1.5px solid var(--primary)' : '1px solid var(--border)',
                          background: active ? 'var(--primary-soft)' : 'var(--surface)',
                          color: active ? 'var(--primary)' : 'var(--text-secondary)',
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {m.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {payError && (
                <div
                  style={{
                    padding: '9px 12px',
                    borderRadius: 10,
                    background: 'var(--expense-soft)',
                    color: 'var(--expense)',
                    fontSize: 13,
                  }}
                >
                  {payError}
                </div>
              )}

              <button type="submit" className="btn btn-primary" disabled={payBusy}>
                <CheckCircle2 size={16} />
                {payBusy
                  ? 'Recording...'
                  : `Confirm & Add ${formatINR(paySheetItem.emiAmountPaise)} Expense`}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
