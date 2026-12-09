import { useEffect, useState } from 'react';
import {
  Fingerprint,
  KeyRound,
  Lock,
  LogOut,
  Phone,
  Save,
  User as UserIcon,
} from 'lucide-react';
import type { UserProfile } from '../types';
import { api, authStorage } from '../services/api';
import { authenticateFingerprint, isFingerprintAvailable } from '../utils/biometric';
import { paiseToRupeesInput, parseRupeesToPaise } from '../utils/format';

interface SettingsScreenProps {
  user: UserProfile;
  onUpdated: (user: UserProfile) => void;
  onLock: () => void;
  onSignOut: () => void;
}

export function SettingsScreen({
  user,
  onUpdated,
  onLock,
  onSignOut,
}: SettingsScreenProps) {
  // Profile & Budget
  const [name, setName] = useState(user.name);
  const [budgetInput, setBudgetInput] = useState(
    user.monthlyBudgetPaise ? paiseToRupeesInput(user.monthlyBudgetPaise) : ''
  );
  const [salaryInput, setSalaryInput] = useState(
    user.salaryPaise ? paiseToRupeesInput(user.salaryPaise) : ''
  );
  const [salaryDayInput, setSalaryDayInput] = useState(
    user.salaryDay ? String(user.salaryDay) : ''
  );
  const [biometricEnabled, setBiometricEnabled] = useState(user.biometricEnabled);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Change Mobile Number
  const [newPhone, setNewPhone] = useState(user.phone);
  const [phonePin, setPhonePin] = useState('');
  const [savingPhone, setSavingPhone] = useState(false);
  const [phoneMsg, setPhoneMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Change Password / PIN
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);
  const [pinMsg, setPinMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setName(user.name);
    setBudgetInput(user.monthlyBudgetPaise ? paiseToRupeesInput(user.monthlyBudgetPaise) : '');
    setSalaryInput(user.salaryPaise ? paiseToRupeesInput(user.salaryPaise) : '');
    setSalaryDayInput(user.salaryDay ? String(user.salaryDay) : '');
    setBiometricEnabled(user.biometricEnabled);
    setNewPhone(user.phone);
    isFingerprintAvailable().then(setBiometricAvailable);
  }, [user]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileMsg(null);
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setProfileMsg({ type: 'err', text: 'Display name must be at least 2 characters.' });
      return;
    }

    let monthlyBudgetPaise: number | null = null;
    if (budgetInput.trim()) {
      const parsed = parseRupeesToPaise(budgetInput);
      if (!parsed) {
        setProfileMsg({ type: 'err', text: 'Enter a valid limit greater than ₹0, or leave blank.' });
        return;
      }
      monthlyBudgetPaise = parsed;
    }

    let salaryPaise: number | null = null;
    if (salaryInput.trim()) {
      const parsed = parseRupeesToPaise(salaryInput);
      if (!parsed) {
        setProfileMsg({ type: 'err', text: 'Enter a valid monthly salary greater than ₹0, or leave blank.' });
        return;
      }
      salaryPaise = parsed;
    }

    let salaryDay: number | null = null;
    if (salaryDayInput.trim()) {
      const d = Number(salaryDayInput);
      if (!Number.isInteger(d) || d < 1 || d > 31) {
        setProfileMsg({ type: 'err', text: 'Salary date must be a day between 1 and 31.' });
        return;
      }
      salaryDay = d;
    }

    if ((salaryPaise && !salaryDay) || (!salaryPaise && salaryDay)) {
      setProfileMsg({ type: 'err', text: 'Enter both Monthly Salary and Salary Date (or leave both blank).' });
      return;
    }

    setSavingProfile(true);
    try {
      const { user: updated } = await api.updateProfile({
        name: trimmed,
        monthlyBudgetPaise,
        salaryPaise,
        salaryDay,
      });
      authStorage.updateSavedProfile(updated);
      onUpdated(updated);
      setProfileMsg({ type: 'ok', text: 'Profile, limit & salary settings saved.' });
    } catch (err) {
      setProfileMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update profile',
      });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePhone(e: React.FormEvent) {
    e.preventDefault();
    setPhoneMsg(null);
    const digits = newPhone.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15) {
      setPhoneMsg({ type: 'err', text: 'Enter a valid 10 to 15 digit mobile number.' });
      return;
    }
    if (newPhone.trim() === user.phone) {
      setPhoneMsg({ type: 'err', text: 'New mobile number is the same as your current number.' });
      return;
    }
    if (!/^\d{4,6}$/.test(phonePin)) {
      setPhoneMsg({ type: 'err', text: 'Enter your current 4–6 digit PIN to confirm.' });
      return;
    }

    setSavingPhone(true);
    try {
      const { user: updated } = await api.updateProfile({
        phone: newPhone.trim(),
        currentPin: phonePin,
      });
      authStorage.updateSavedProfile(updated);
      onUpdated(updated);
      setPhonePin('');
      setPhoneMsg({ type: 'ok', text: 'Mobile number updated successfully.' });
    } catch (err) {
      setPhoneMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update mobile number',
      });
    } finally {
      setSavingPhone(false);
    }
  }

  async function handleChangePin(e: React.FormEvent) {
    e.preventDefault();
    setPinMsg(null);
    if (!/^\d{4,6}$/.test(currentPin)) {
      setPinMsg({ type: 'err', text: 'Current PIN must be 4 to 6 digits.' });
      return;
    }
    if (!/^\d{4,6}$/.test(newPin)) {
      setPinMsg({ type: 'err', text: 'New PIN must be 4 to 6 digits.' });
      return;
    }
    if (newPin !== confirmPin) {
      setPinMsg({ type: 'err', text: 'New PIN and confirmation do not match.' });
      return;
    }

    setSavingPin(true);
    try {
      const { user: updated } = await api.updateProfile({
        currentPin,
        newPin,
      });
      authStorage.updateSavedProfile(updated);
      onUpdated(updated);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setPinMsg({ type: 'ok', text: 'Login PIN / password updated.' });
    } catch (err) {
      setPinMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update PIN',
      });
    } finally {
      setSavingPin(false);
    }
  }

  async function handleToggleBiometric() {
    setProfileMsg(null);
    const nextVal = !biometricEnabled;
    if (nextVal && biometricAvailable) {
      const res = await authenticateFingerprint('Confirm fingerprint to enable biometric unlock');
      if (!res.success) {
        setProfileMsg({ type: 'err', text: res.error || 'Fingerprint verification failed.' });
        return;
      }
    }
    try {
      const { user: updated } = await api.updateProfile({ biometricEnabled: nextVal });
      authStorage.updateSavedProfile(updated);
      setBiometricEnabled(updated.biometricEnabled);
      onUpdated(updated);
    } catch (err) {
      setProfileMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update biometric setting',
      });
    }
  }

  return (
    <div className="page-content">
      <div>
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
          Account & Preferences
        </div>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>User Settings</h1>
      </div>

      {/* Profile & Monthly Limit */}
      <form className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 11 }} onSubmit={handleSaveProfile}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 14, fontWeight: 700 }}>
          <UserIcon size={16} color="var(--primary)" />
          <span>Profile & Monthly Limit</span>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
            Display Name
          </label>
          <input
            type="text"
            className="input-field"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={50}
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
            Monthly Safe-to-Spend Limit (₹)
          </label>
          <input
            type="text"
            inputMode="decimal"
            className="input-field"
            placeholder="Blank = auto-calculated from monthly income"
            value={budgetInput}
            onChange={(e) => {
              if (/^\d*\.?\d{0,2}$/.test(e.target.value)) setBudgetInput(e.target.value);
            }}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 8 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
              Monthly Salary (₹)
            </label>
            <input
              type="text"
              inputMode="decimal"
              className="input-field"
              placeholder="Auto-credit income"
              value={salaryInput}
              onChange={(e) => {
                if (/^\d*\.?\d{0,2}$/.test(e.target.value)) setSalaryInput(e.target.value);
              }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
              Salary Day (1–31)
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
        </div>
        {user.salaryPaise && user.salaryDay && (
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Auto-adds your salary to Income on day {user.salaryDay} of each month.
          </div>
        )}

        {profileMsg && (
          <div
            style={{
              padding: '8px 10px',
              borderRadius: 10,
              fontSize: 12,
              fontWeight: 600,
              background: profileMsg.type === 'ok' ? 'var(--income-soft)' : 'var(--expense-soft)',
              color: profileMsg.type === 'ok' ? 'var(--income)' : 'var(--expense)',
            }}
          >
            {profileMsg.text}
          </div>
        )}

        <button type="submit" className="btn btn-primary" disabled={savingProfile}>
          <Save size={15} />
          {savingProfile ? 'Saving...' : 'Save Profile'}
        </button>
      </form>

      {/* Change Mobile Number */}
      <form className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 11 }} onSubmit={handleChangePhone}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 14, fontWeight: 700 }}>
            <Phone size={16} color="var(--primary)" />
            Change Mobile Number
          </span>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Current: {user.phone}</span>
        </div>

        <input
          type="tel"
          className="input-field"
          placeholder="New 10–15 digit mobile number"
          value={newPhone}
          onChange={(e) => setNewPhone(e.target.value)}
        />
        <input
          type="password"
          inputMode="numeric"
          maxLength={6}
          className="input-field"
          placeholder="Current PIN to confirm"
          value={phonePin}
          onChange={(e) => {
            if (/^\d*$/.test(e.target.value)) setPhonePin(e.target.value);
          }}
        />

        {phoneMsg && (
          <div
            style={{
              padding: '8px 10px',
              borderRadius: 10,
              fontSize: 12,
              fontWeight: 600,
              background: phoneMsg.type === 'ok' ? 'var(--income-soft)' : 'var(--expense-soft)',
              color: phoneMsg.type === 'ok' ? 'var(--income)' : 'var(--expense)',
            }}
          >
            {phoneMsg.text}
          </div>
        )}

        <button type="submit" className="btn btn-secondary" disabled={savingPhone}>
          {savingPhone ? 'Updating...' : 'Update Mobile Number'}
        </button>
      </form>

      {/* Change Password / PIN */}
      <form className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 11 }} onSubmit={handleChangePin}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 14, fontWeight: 700 }}>
          <KeyRound size={16} color="var(--primary)" />
          <span>Change Login PIN / Password</span>
        </div>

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
        />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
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
        </div>

        {pinMsg && (
          <div
            style={{
              padding: '8px 10px',
              borderRadius: 10,
              fontSize: 12,
              fontWeight: 600,
              background: pinMsg.type === 'ok' ? 'var(--income-soft)' : 'var(--expense-soft)',
              color: pinMsg.type === 'ok' ? 'var(--income)' : 'var(--expense)',
            }}
          >
            {pinMsg.text}
          </div>
        )}

        <button type="submit" className="btn btn-secondary" disabled={savingPin}>
          {savingPin ? 'Updating...' : 'Update PIN / Password'}
        </button>
      </form>

      {/* Biometric & Session Actions */}
      <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <button
          type="button"
          onClick={handleToggleBiometric}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '11px 13px',
            borderRadius: 12,
            border: '1px solid var(--border)',
            background: biometricEnabled ? 'var(--primary-soft)' : 'var(--bg)',
            color: biometricEnabled ? 'var(--primary)' : 'var(--text)',
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Fingerprint size={18} />
            Fingerprint Unlock
            {!biometricAvailable && (
              <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--text-muted)' }}>
                (Android device)
              </span>
            )}
          </span>
          <span>{biometricEnabled ? 'ON' : 'OFF'}</span>
        </button>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button type="button" className="btn btn-secondary" onClick={onLock}>
            <Lock size={15} />
            Lock App
          </button>
          <button type="button" className="btn btn-danger" onClick={onSignOut}>
            <LogOut size={15} />
            Logout
          </button>
        </div>
      </div>
    </div>
  );
}
