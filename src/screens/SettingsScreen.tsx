import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowLeft,
  Bell,
  CalendarClock,
  ChevronRight,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  Pencil,
  SlidersHorizontal,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import type { DashboardData, UserProfile } from '../types';
import { api, authStorage } from '../services/api';
import { authenticateFingerprint, isFingerprintAvailable } from '../utils/biometric';
import { useLanguage } from '../i18n';
import {
  isSoundNotificationsEnabled,
  requestAppNotificationPermission,
  sendAppNotification,
  SOUND_NOTIFY_KEY,
} from '../utils/notifications';
import {
  formatINR,
  formatMonthLabel,
  getCurrentMonthKey,
  paiseToRupeesInput,
  parseRupeesToPaise,
} from '../utils/format';

export const HIDE_BALANCES_KEY = 'expense_tracker_hide_balances';
export const AI_AUTOCAT_KEY = 'expense_tracker_ai_autocat';

interface SettingsScreenProps {
  user: UserProfile;
  onUpdated: (user: UserProfile) => void;
  onLock: () => void;
  onSignOut: () => void;
}

type ActiveModal = 'profile' | 'limit' | 'salary' | 'pin' | null;

export function SettingsScreen({
  user,
  onUpdated,
  onLock,
  onSignOut,
}: SettingsScreenProps) {
  const navigate = useNavigate();
  const { lang, setLang, t } = useLanguage();
  const currentMonth = getCurrentMonthKey();

  const [dashboard, setDashboard] = useState<DashboardData | null>(() => {
    try {
      const raw = sessionStorage.getItem(`expense_tracker_dash_${user.id}_${currentMonth}`);
      return raw ? (JSON.parse(raw) as DashboardData) : null;
    } catch {
      return null;
    }
  });

  const [biometricEnabled, setBiometricEnabled] = useState(user.biometricEnabled);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [hideBalances, setHideBalances] = useState(
    () => localStorage.getItem(HIDE_BALANCES_KEY) === 'true'
  );
  const [aiAutoCat, setAiAutoCat] = useState(
    () => localStorage.getItem(AI_AUTOCAT_KEY) !== 'false'
  );
  const [soundNotify, setSoundNotify] = useState(() => isSoundNotificationsEnabled());
  const [testNotifyStatus, setTestNotifyStatus] = useState('');

  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState('');

  // Profile & Phone modal state
  const [editName, setEditName] = useState(user.name);
  const [editPhone, setEditPhone] = useState(user.phone);
  const [phonePin, setPhonePin] = useState('');

  // Monthly Limit modal state
  const [limitInput, setLimitInput] = useState('');

  // Salary modal state
  const [salaryInput, setSalaryInput] = useState('');
  const [salaryDayInput, setSalaryDayInput] = useState('');

  // Change PIN modal state
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');

  useEffect(() => {
    setBiometricEnabled(user.biometricEnabled);
    isFingerprintAvailable().then(setBiometricAvailable);
    api
      .getDashboard(currentMonth)
      .then(setDashboard)
      .catch(() => {});
  }, [user, currentMonth]);

  function openModal(modal: ActiveModal) {
    setModalError('');
    if (modal === 'profile') {
      setEditName(user.name);
      setEditPhone(user.phone);
      setPhonePin('');
    } else if (modal === 'limit') {
      setLimitInput(user.monthlyBudgetPaise ? paiseToRupeesInput(user.monthlyBudgetPaise) : '');
    } else if (modal === 'salary') {
      setSalaryInput(user.salaryPaise ? paiseToRupeesInput(user.salaryPaise) : '');
      setSalaryDayInput(user.salaryDay ? String(user.salaryDay) : '');
    } else if (modal === 'pin') {
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
    }
    setActiveModal(modal);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setModalError('');
    const trimmed = editName.trim();
    if (trimmed.length < 2) {
      setModalError('Display name must be at least 2 characters.');
      return;
    }
    const phoneChanged = editPhone.trim() !== user.phone;
    if (phoneChanged) {
      const digits = editPhone.replace(/\D/g, '');
      if (digits.length < 10 || digits.length > 15) {
        setModalError('Enter a valid 10 to 15 digit mobile number.');
        return;
      }
      if (!/^\d{4,6}$/.test(phonePin)) {
        setModalError('Enter your current PIN to change mobile number.');
        return;
      }
    }

    setBusy(true);
    try {
      const { user: updated } = await api.updateProfile({
        name: trimmed,
        ...(phoneChanged ? { phone: editPhone.trim(), currentPin: phonePin } : {}),
      });
      authStorage.updateSavedProfile(updated);
      onUpdated(updated);
      setActiveModal(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveLimit(e: React.FormEvent) {
    e.preventDefault();
    setModalError('');
    let monthlyBudgetPaise: number | null = null;
    if (limitInput.trim()) {
      const parsed = parseRupeesToPaise(limitInput);
      if (!parsed) {
        setModalError('Enter an amount greater than ₹0, or leave blank for auto.');
        return;
      }
      monthlyBudgetPaise = parsed;
    }

    setBusy(true);
    try {
      const { user: updated } = await api.updateProfile({ monthlyBudgetPaise });
      authStorage.updateSavedProfile(updated);
      onUpdated(updated);
      const freshDash = await api.getDashboard(currentMonth).catch(() => null);
      if (freshDash) setDashboard(freshDash);
      setActiveModal(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to update limit');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveSalary(e: React.FormEvent) {
    e.preventDefault();
    setModalError('');
    let salaryPaise: number | null = null;
    if (salaryInput.trim()) {
      const parsed = parseRupeesToPaise(salaryInput);
      if (!parsed) {
        setModalError('Enter a valid salary greater than ₹0, or leave blank.');
        return;
      }
      salaryPaise = parsed;
    }

    let salaryDay: number | null = null;
    if (salaryDayInput.trim()) {
      const d = Number(salaryDayInput);
      if (!Number.isInteger(d) || d < 1 || d > 31) {
        setModalError('Salary day must be between 1 and 31.');
        return;
      }
      salaryDay = d;
    }

    if ((salaryPaise && !salaryDay) || (!salaryPaise && salaryDay)) {
      setModalError('Enter both Monthly Salary and Salary Day, or leave both blank.');
      return;
    }

    setBusy(true);
    try {
      const { user: updated } = await api.updateProfile({ salaryPaise, salaryDay });
      authStorage.updateSavedProfile(updated);
      onUpdated(updated);
      setActiveModal(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to update salary');
    } finally {
      setBusy(false);
    }
  }

  async function handleSavePin(e: React.FormEvent) {
    e.preventDefault();
    setModalError('');
    if (!/^\d{4,6}$/.test(currentPin)) {
      setModalError('Current PIN must be 4 to 6 digits.');
      return;
    }
    if (!/^\d{4,6}$/.test(newPin)) {
      setModalError('New PIN must be 4 to 6 digits.');
      return;
    }
    if (newPin !== confirmPin) {
      setModalError('New PIN and confirmation do not match.');
      return;
    }

    setBusy(true);
    try {
      const { user: updated } = await api.updateProfile({ currentPin, newPin });
      authStorage.updateSavedProfile(updated);
      onUpdated(updated);
      setActiveModal(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to update PIN');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleBiometric() {
    const nextVal = !biometricEnabled;
    if (nextVal && biometricAvailable) {
      const res = await authenticateFingerprint('Confirm fingerprint to enable biometric unlock');
      if (!res.success) return;
    }
    setBiometricEnabled(nextVal);
    try {
      const { user: updated } = await api.updateProfile({ biometricEnabled: nextVal });
      authStorage.updateSavedProfile(updated);
      onUpdated(updated);
    } catch {
      setBiometricEnabled(!nextVal);
    }
  }

  function handleToggleHideBalances() {
    const next = !hideBalances;
    setHideBalances(next);
    localStorage.setItem(HIDE_BALANCES_KEY, String(next));
  }

  function handleToggleAutoCat() {
    const next = !aiAutoCat;
    setAiAutoCat(next);
    localStorage.setItem(AI_AUTOCAT_KEY, String(next));
  }

  async function handleToggleSoundNotify() {
    const next = !soundNotify;
    setSoundNotify(next);
    localStorage.setItem(SOUND_NOTIFY_KEY, String(next));
    if (next) {
      await requestAppNotificationPermission();
    }
  }

  async function handleTestNotification() {
    setTestNotifyStatus('Sending...');
    const res = await sendAppNotification({
      id: 9999,
      title: 'ExpenseTracker Reminder',
      body: 'Sound notifications are working!',
      force: true,
    });
    setTestNotifyStatus(res.shown ? 'Sent!' : 'Blocked (check permission)');
    setTimeout(() => setTestNotifyStatus(''), 3000);
  }

  const shortMonthName = formatMonthLabel(currentMonth).split(' ')[0].slice(0, 3);
  const dailySpendLimitPaise = dashboard?.safeToSpendPerDayPaise ?? 0;
  const remainingDays = dashboard?.remainingDaysInMonth ?? 0;

  return (
    <div className="page-content" style={{ gap: 14 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Go back"
            style={{
              width: 34,
              height: 34,
              borderRadius: 999,
              border: '1px solid var(--border)',
              background: 'var(--surface)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: 'var(--text)',
            }}
          >
            <ArrowLeft size={16} />
          </button>
          <h1 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>{t('profileSettings')}</h1>
        </div>

        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            padding: '4px 10px',
            borderRadius: 999,
            background: 'var(--primary-soft)',
            color: 'var(--primary)',
          }}
        >
          {t('personal')}
        </span>
      </div>

      {/* Gradient Profile Hero Card */}
      <div
        className="card"
        style={{
          padding: 16,
          background: 'linear-gradient(135deg, #2563eb 0%, #6366f1 55%, #7c3aed 100%)',
          color: '#ffffff',
          border: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <div
            style={{
              width: 46,
              height: 46,
              borderRadius: 999,
              background: '#ffffff',
              color: '#4f46e5',
              fontSize: 18,
              fontWeight: 800,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            {user.name.slice(0, 1).toUpperCase()}
          </div>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 16,
                fontWeight: 800,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {user.name}
            </div>
            <div style={{ fontSize: 12, opacity: 0.88 }}>
              {user.phone} · INR (₹)
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => openModal('profile')}
          style={{
            border: 'none',
            borderRadius: 999,
            background: '#ffffff',
            color: '#4f46e5',
            padding: '6px 12px',
            fontSize: 12,
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          <Pencil size={12} />
          {t('edit')}
        </button>
      </div>

      {/* Budget & Limits */}
      <div className="card" style={{ padding: '6px 14px' }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', padding: '8px 0 4px' }}>
          Budget & Limits
        </div>

        {/* Monthly Safe-to-Spend Limit */}
        <button
          type="button"
          onClick={() => openModal('limit')}
          style={{
            width: '100%',
            border: 'none',
            background: 'transparent',
            padding: '11px 0',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <div style={{ width: 34, height: 34, borderRadius: 999, background: '#ecfdf5', color: 'var(--income)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <ArrowDownLeft size={16} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>Monthly Spend Limit</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Base for safe-to-spend pace</div>
          </div>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            {user.monthlyBudgetPaise ? formatINR(user.monthlyBudgetPaise) : 'Auto'}
            <ChevronRight size={14} color="var(--text-muted)" />
          </span>
        </button>

        {/* Auto Daily Spend Limit */}
        <div
          style={{
            padding: '11px 0',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div style={{ width: 34, height: 34, borderRadius: 999, background: 'var(--primary-soft)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <SlidersHorizontal size={16} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>Daily Spend Limit</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {remainingDays > 0
                ? `${remainingDays} days remaining in ${shortMonthName}`
                : 'Auto from remaining balance'}
            </div>
          </div>
          <span style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--primary)' }}>
            {formatINR(dailySpendLimitPaise)}
          </span>
        </div>

        {/* Monthly Salary & Date */}
        <button
          type="button"
          onClick={() => openModal('salary')}
          style={{
            width: '100%',
            border: 'none',
            background: 'transparent',
            padding: '11px 0',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <div style={{ width: 34, height: 34, borderRadius: 999, background: 'var(--amber-soft)', color: 'var(--amber)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <CalendarClock size={16} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>Monthly Salary & Date</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {user.salaryPaise && user.salaryDay
                ? `Auto-adds income on day ${user.salaryDay} monthly`
                : 'Auto-credit salary income on payday'}
            </div>
          </div>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            {user.salaryPaise ? formatINR(user.salaryPaise) : 'Set'}
            <ChevronRight size={14} color="var(--text-muted)" />
          </span>
        </button>
      </div>

      {/* Security & Privacy */}
      <div className="card" style={{ padding: '6px 14px' }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', padding: '8px 0 4px' }}>
          Security & Privacy
        </div>

        <div
          style={{
            padding: '11px 0',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div style={{ width: 34, height: 34, borderRadius: 999, background: 'var(--violet-soft)', color: 'var(--violet)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Lock size={16} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700 }}>App Lock (Biometrics)</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              Require fingerprint or PIN{!biometricAvailable ? ' (Android)' : ''}
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={biometricEnabled}
            className={`toggle-switch ${biometricEnabled ? 'on' : ''}`}
            onClick={handleToggleBiometric}
          >
            <span className="toggle-thumb" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => openModal('pin')}
          style={{
            width: '100%',
            border: 'none',
            background: 'transparent',
            padding: '11px 0',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <div style={{ width: 34, height: 34, borderRadius: 999, background: 'var(--indigo-soft)', color: 'var(--indigo)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <KeyRound size={16} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>Change PIN / Password</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Update your 4–6 digit login PIN</div>
          </div>
          <ChevronRight size={16} color="var(--text-muted)" />
        </button>

        <div
          style={{
            padding: '11px 0',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div style={{ width: 34, height: 34, borderRadius: 999, background: 'var(--sky-soft)', color: 'var(--sky)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <EyeOff size={16} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700 }}>Hide Balances on Launch</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Mask dashboard totals until tapped</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={hideBalances}
            className={`toggle-switch ${hideBalances ? 'on' : ''}`}
            onClick={handleToggleHideBalances}
          >
            <span className="toggle-thumb" />
          </button>
        </div>
      </div>

      {/* Preferences */}
      <div className="card" style={{ padding: '6px 14px' }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', padding: '8px 0 4px' }}>
          {t('preferences')}
        </div>

        {/* Language Switcher (English / Malayalam) */}
        <div
          style={{
            padding: '11px 0',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ width: 34, height: 34, borderRadius: 999, background: 'var(--indigo-soft)', color: 'var(--indigo)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Globe size={16} />
          </div>
          <div style={{ flex: 1, minWidth: 130 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700 }}>{t('language')}</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t('languageSub')}</div>
          </div>
          <div
            style={{
              display: 'inline-flex',
              gap: 4,
              padding: 3,
              background: 'var(--surface-muted)',
              borderRadius: 999,
            }}
          >
            <button
              type="button"
              onClick={() => setLang('en')}
              style={{
                border: 'none',
                borderRadius: 999,
                padding: '5px 10px',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                background: lang === 'en' ? 'var(--surface)' : 'transparent',
                color: lang === 'en' ? 'var(--primary)' : 'var(--text-secondary)',
                boxShadow: lang === 'en' ? 'var(--shadow-sm)' : 'none',
              }}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLang('ml')}
              style={{
                border: 'none',
                borderRadius: 999,
                padding: '5px 10px',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
                background: lang === 'ml' ? 'var(--surface)' : 'transparent',
                color: lang === 'ml' ? 'var(--primary)' : 'var(--text-secondary)',
                boxShadow: lang === 'ml' ? 'var(--shadow-sm)' : 'none',
              }}
            >
              മലയാളം
            </button>
          </div>
        </div>

        <div
          style={{
            padding: '11px 0',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div style={{ width: 34, height: 34, borderRadius: 999, background: '#fff7ed', color: '#ea580c', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Tag size={16} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700 }}>{t('aiAutoCat')}</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t('aiAutoCatSub')}</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={aiAutoCat}
            className={`toggle-switch ${aiAutoCat ? 'on' : ''}`}
            onClick={handleToggleAutoCat}
          >
            <span className="toggle-thumb" />
          </button>
        </div>

        {/* Sound Notifications */}
        <div
          style={{
            padding: '11px 0',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div style={{ width: 34, height: 34, borderRadius: 999, background: 'var(--amber-soft)', color: 'var(--amber)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Bell size={16} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700 }}>Sound Notifications</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              EMI & reminder alerts with sound
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={soundNotify}
            className={`toggle-switch ${soundNotify ? 'on' : ''}`}
            onClick={handleToggleSoundNotify}
          >
            <span className="toggle-thumb" />
          </button>
        </div>

        {/* Dedicated Test Notification Button */}
        <button
          type="button"
          onClick={handleTestNotification}
          style={{
            width: '100%',
            border: 'none',
            background: 'transparent',
            padding: '11px 0',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <div style={{ width: 34, height: 34, borderRadius: 999, background: 'var(--primary-soft)', color: 'var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Bell size={16} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>Test Notification</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {testNotifyStatus || 'Send a sample alert with sound'}
            </div>
          </div>
          <span className="chip active" style={{ padding: '5px 11px', fontSize: 11 }}>
            Send Test
          </span>
        </button>

        <button
          type="button"
          onClick={onLock}
          style={{
            width: '100%',
            border: 'none',
            background: 'transparent',
            padding: '11px 0',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <div style={{ width: 34, height: 34, borderRadius: 999, background: 'var(--violet-soft)', color: 'var(--violet)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Sparkles size={16} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>{t('lockAppNow')}</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t('lockAppNowSub')}</div>
          </div>
          <ChevronRight size={16} color="var(--text-muted)" />
        </button>
      </div>

      {/* Sign Out Card */}
      <button
        type="button"
        onClick={onSignOut}
        className="card"
        style={{
          padding: '12px 14px',
          background: '#fff1f2',
          border: '1px solid #fecdd3',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <div style={{ width: 34, height: 34, borderRadius: 999, background: '#ffe4e6', color: 'var(--expense)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <LogOut size={16} />
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--expense)' }}>{t('signOut')}</div>
          <div style={{ fontSize: 11, color: '#9f1239' }}>{t('signOutSub')}</div>
        </div>
        <ChevronRight size={16} color="var(--expense)" />
      </button>

      {/* Edit Popups */}
      {activeModal && (
        <div className="sheet-backdrop" onClick={() => setActiveModal(null)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
                {activeModal === 'profile'
                  ? 'Edit Profile & Mobile Number'
                  : activeModal === 'limit'
                    ? 'Edit Monthly Spend Limit'
                    : activeModal === 'salary'
                      ? 'Monthly Salary & Date'
                      : 'Change Login PIN / Password'}
              </h2>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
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

            {activeModal === 'profile' && (
              <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Display Name</label>
                  <input
                    type="text"
                    className="input-field"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    maxLength={50}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Mobile Number</label>
                  <input
                    type="tel"
                    className="input-field"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                  />
                </div>
                {editPhone.trim() !== user.phone && (
                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Current PIN (to confirm number change)</label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      className="input-field"
                      placeholder="Enter current PIN"
                      value={phonePin}
                      onChange={(e) => {
                        if (/^\d*$/.test(e.target.value)) setPhonePin(e.target.value);
                      }}
                    />
                  </div>
                )}
                {modalError && <div className="field-error">{modalError}</div>}
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Saving...' : 'Save Changes'}
                </button>
              </form>
            )}

            {activeModal === 'limit' && (
              <form onSubmit={handleSaveLimit} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
                    Monthly Safe-to-Spend Limit (₹)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    className="input-field"
                    placeholder="Leave blank for auto (based on income)"
                    value={limitInput}
                    onChange={(e) => {
                      if (/^\d*\.?\d{0,2}$/.test(e.target.value)) setLimitInput(e.target.value);
                    }}
                    autoFocus
                  />
                </div>
                {modalError && <div className="field-error">{modalError}</div>}
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Saving...' : 'Save Limit'}
                </button>
              </form>
            )}

            {activeModal === 'salary' && (
              <form onSubmit={handleSaveSalary} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
                    Monthly Salary (₹)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    className="input-field"
                    placeholder="e.g. 46000"
                    value={salaryInput}
                    onChange={(e) => {
                      if (/^\d*\.?\d{0,2}$/.test(e.target.value)) setSalaryInput(e.target.value);
                    }}
                    autoFocus
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
                    Salary Credit Day (1–31)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    className="input-field"
                    placeholder="e.g. 1"
                    value={salaryDayInput}
                    onChange={(e) => setSalaryDayInput(e.target.value)}
                  />
                </div>
                {modalError && <div className="field-error">{modalError}</div>}
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Saving...' : 'Save Salary'}
                </button>
              </form>
            )}

            {activeModal === 'pin' && (
              <form onSubmit={handleSavePin} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  className="input-field"
                  placeholder="Current PIN"
                  value={currentPin}
                  onChange={(e) => {
                    if (/^\d*$/.test(e.target.value)) setCurrentPin(e.target.value);
                  }}
                  autoFocus
                />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  className="input-field"
                  placeholder="New 4–6 digit PIN"
                  value={newPin}
                  onChange={(e) => {
                    if (/^\d*$/.test(e.target.value)) setNewPin(e.target.value);
                  }}
                />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  className="input-field"
                  placeholder="Confirm new PIN"
                  value={confirmPin}
                  onChange={(e) => {
                    if (/^\d*$/.test(e.target.value)) setConfirmPin(e.target.value);
                  }}
                />
                {modalError && <div className="field-error">{modalError}</div>}
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Updating...' : 'Update PIN'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
