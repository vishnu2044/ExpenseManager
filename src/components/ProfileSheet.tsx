import { useEffect, useState } from 'react';
import { Fingerprint, KeyRound, Lock, LogOut, Save, X } from 'lucide-react';
import type { UserProfile } from '../types';
import { api, authStorage } from '../services/api';
import { authenticateFingerprint, isFingerprintAvailable } from '../utils/biometric';
import { paiseToRupeesInput, parseRupeesToPaise } from '../utils/format';

interface ProfileSheetProps {
  open: boolean;
  user: UserProfile;
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
  onLock: () => void;
  onSignOut: () => void;
}

export function ProfileSheet({
  open,
  user,
  onClose,
  onUpdated,
  onLock,
  onSignOut,
}: ProfileSheetProps) {
  const [name, setName] = useState(user.name);
  const [budgetInput, setBudgetInput] = useState(
    user.monthlyBudgetPaise ? paiseToRupeesInput(user.monthlyBudgetPaise) : ''
  );
  const [biometricEnabled, setBiometricEnabled] = useState(user.biometricEnabled);
  const [biometricAvailable, setBiometricAvailable] = useState(false);

  const [showPinChange, setShowPinChange] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');

  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<{
    name?: string;
    budget?: string;
    currentPin?: string;
    newPin?: string;
    form?: string;
  }>({});
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(user.name);
    setBudgetInput(user.monthlyBudgetPaise ? paiseToRupeesInput(user.monthlyBudgetPaise) : '');
    setBiometricEnabled(user.biometricEnabled);
    setShowPinChange(false);
    setCurrentPin('');
    setNewPin('');
    setErrors({});
    setSuccessMsg('');
    isFingerprintAvailable().then(setBiometricAvailable);
  }, [open, user]);

  if (!open) return null;

  async function handleToggleBiometric() {
    setErrors({});
    if (!biometricEnabled && biometricAvailable) {
      const res = await authenticateFingerprint('Confirm fingerprint to enable biometric unlock');
      if (!res.success) {
        setErrors({ form: res.error || 'Fingerprint verification failed.' });
        return;
      }
    }
    setBiometricEnabled((prev) => !prev);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSuccessMsg('');
    const nextErrors: typeof errors = {};

    if (!name.trim()) {
      nextErrors.name = 'Display name is required.';
    } else if (name.trim().length < 2) {
      nextErrors.name = 'Display name must be at least 2 characters.';
    }

    let monthlyBudgetPaise: number | null = null;
    if (budgetInput.trim()) {
      const parsed = parseRupeesToPaise(budgetInput);
      if (!parsed) {
        nextErrors.budget = 'Enter an amount greater than ₹0, or leave blank.';
      } else {
        monthlyBudgetPaise = parsed;
      }
    }

    if (showPinChange) {
      if (!currentPin) {
        nextErrors.currentPin = 'Current PIN is required.';
      } else if (!/^\d{4,6}$/.test(currentPin)) {
        nextErrors.currentPin = 'Current PIN must be 4 to 6 digits.';
      }
      if (!newPin) {
        nextErrors.newPin = 'New PIN is required.';
      } else if (!/^\d{4,6}$/.test(newPin)) {
        nextErrors.newPin = 'New PIN must be 4 to 6 digits.';
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setSaving(true);
    try {
      const { user: updated } = await api.updateProfile({
        name: name.trim(),
        monthlyBudgetPaise,
        biometricEnabled,
        ...(showPinChange ? { currentPin, newPin } : {}),
      });
      authStorage.updateSavedProfile(updated);
      onUpdated(updated);
      setSuccessMsg('Profile updated.');
      setShowPinChange(false);
      setCurrentPin('');
      setNewPin('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update profile';
      if (/current pin/i.test(msg)) setErrors({ currentPin: msg });
      else if (/new pin/i.test(msg)) setErrors({ newPin: msg });
      else if (/name/i.test(msg)) setErrors({ name: msg });
      else if (/budget/i.test(msg)) setErrors({ budget: msg });
      else setErrors({ form: msg });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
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
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Profile & Security</h2>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{user.phone}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              width: 34,
              height: 34,
              borderRadius: 999,
              border: 'none',
              background: 'var(--surface-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              Display Name
            </label>
            <input
              type="text"
              className={`input-field ${errors.name ? 'input-error' : ''}`}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
              }}
              maxLength={50}
            />
            {errors.name && <div className="field-error">{errors.name}</div>}
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              Monthly Safe-to-Spend Limit (₹)
            </label>
            <input
              type="text"
              inputMode="decimal"
              className={`input-field ${errors.budget ? 'input-error' : ''}`}
              placeholder="Blank = auto-calculated from monthly income"
              value={budgetInput}
              onChange={(e) => {
                if (/^\d*\.?\d{0,2}$/.test(e.target.value)) {
                  setBudgetInput(e.target.value);
                  if (errors.budget) setErrors((prev) => ({ ...prev, budget: undefined }));
                }
              }}
            />
            {errors.budget && <div className="field-error">{errors.budget}</div>}
          </div>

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

          <button
            type="button"
            className="btn btn-secondary"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => setShowPinChange((s) => !s)}
          >
            <KeyRound size={16} />
            {showPinChange ? 'Cancel PIN Change' : 'Change Login PIN'}
          </button>

          {showPinChange && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  className={`input-field ${errors.currentPin ? 'input-error' : ''}`}
                  placeholder="Current PIN"
                  value={currentPin}
                  onChange={(e) => {
                    if (/^\d*$/.test(e.target.value)) {
                      setCurrentPin(e.target.value);
                      if (errors.currentPin) setErrors((prev) => ({ ...prev, currentPin: undefined }));
                    }
                  }}
                />
                {errors.currentPin && <div className="field-error">{errors.currentPin}</div>}
              </div>
              <div>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  className={`input-field ${errors.newPin ? 'input-error' : ''}`}
                  placeholder="New 4–6 digit PIN"
                  value={newPin}
                  onChange={(e) => {
                    if (/^\d*$/.test(e.target.value)) {
                      setNewPin(e.target.value);
                      if (errors.newPin) setErrors((prev) => ({ ...prev, newPin: undefined }));
                    }
                  }}
                />
                {errors.newPin && <div className="field-error">{errors.newPin}</div>}
              </div>
            </div>
          )}

          {errors.form && (
            <div
              style={{
                padding: '9px 12px',
                borderRadius: 10,
                background: 'var(--expense-soft)',
                color: 'var(--expense)',
                fontSize: 13,
              }}
            >
              {errors.form}
            </div>
          )}

          {successMsg && (
            <div
              style={{
                padding: '9px 12px',
                borderRadius: 10,
                background: 'var(--income-soft)',
                color: 'var(--income)',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              {successMsg}
            </div>
          )}

          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={16} />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </form>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 8,
            marginTop: 14,
            paddingTop: 14,
            borderTop: '1px solid var(--border)',
          }}
        >
          <button type="button" className="btn btn-secondary" onClick={onLock}>
            <Lock size={15} /> Lock App
          </button>
          <button type="button" className="btn btn-danger" onClick={onSignOut}>
            <LogOut size={15} /> Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}
