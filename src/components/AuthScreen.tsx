import { useCallback, useEffect, useState } from 'react';
import { Delete, Fingerprint, Lock, Phone, ShieldCheck, UserPlus, Wallet } from 'lucide-react';
import type { AuthResponse, UserProfile } from '../types';
import { api, authStorage } from '../services/api';
import { authenticateFingerprint, isFingerprintAvailable } from '../utils/biometric';
import { parseRupeesToPaise } from '../utils/format';

type AuthMode = 'unlock' | 'login' | 'register';

interface AuthScreenProps {
  savedProfile: { name: string; phone: string; biometricEnabled: boolean } | null;
  hasToken: boolean;
  onAuthenticated: (user: UserProfile) => void;
}

interface FieldErrors {
  name?: string;
  phone?: string;
  pin?: string;
  confirmPin?: string;
  budget?: string;
  form?: string;
}

function validatePhoneField(raw: string): string | undefined {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return 'Mobile number is required.';
  if (digits.length < 10) {
    return `Mobile number must be at least 10 digits (currently ${digits.length}).`;
  }
  if (digits.length > 15) {
    return `Mobile number cannot exceed 15 digits (currently ${digits.length}).`;
  }
  return undefined;
}

function scrollInputIntoView(e: React.FocusEvent<HTMLInputElement>) {
  const target = e.currentTarget;
  setTimeout(() => {
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, 180);
}

export function AuthScreen({ savedProfile, hasToken, onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>(savedProfile ? 'unlock' : 'login');
  const [biometricAvailable, setBiometricAvailable] = useState(false);

  // Unlock / Login state
  const [phone, setPhone] = useState(savedProfile?.phone ?? '');
  const [pin, setPin] = useState('');

  // Register state
  const [name, setName] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [budgetInput, setBudgetInput] = useState('');
  const [enableBiometricOnRegister, setEnableBiometricOnRegister] = useState(true);

  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});

  useEffect(() => {
    isFingerprintAvailable().then(setBiometricAvailable);
  }, []);

  const handleFingerprintUnlock = useCallback(async () => {
    if (!savedProfile || busy) return;
    setErrors({});
    const result = await authenticateFingerprint(`Unlock ${savedProfile.name}'s wallet`);
    if (!result.success) {
      if (result.error && !/cancel|use pin/i.test(result.error)) {
        setErrors({ form: result.error });
      }
      return;
    }

    if (!authStorage.getToken()) {
      setErrors({ form: 'Session expired. Enter your 4-digit PIN once to refresh.' });
      return;
    }

    setBusy(true);
    try {
      const { user } = await api.getMe();
      authStorage.updateSavedProfile(user);
      onAuthenticated(user);
    } catch (err) {
      authStorage.clearToken();
      setErrors({
        form:
          err instanceof Error
            ? `${err.message} Enter your PIN to sign in.`
            : 'Session expired. Enter your PIN to sign in.',
      });
    } finally {
      setBusy(false);
    }
  }, [savedProfile, busy, onAuthenticated]);

  useEffect(() => {
    if (
      mode === 'unlock' &&
      savedProfile?.biometricEnabled &&
      hasToken &&
      biometricAvailable
    ) {
      const t = setTimeout(() => {
        void handleFingerprintUnlock();
      }, 250);
      return () => clearTimeout(t);
    }
  }, [mode, savedProfile, hasToken, biometricAvailable, handleFingerprintUnlock]);

  const submitPinLogin = useCallback(
    async (targetPhone: string, targetPin: string) => {
      if (busy) return;
      setBusy(true);
      setErrors({});
      try {
        const res: AuthResponse = await api.login({ phone: targetPhone, pin: targetPin });
        authStorage.setSession(res.token, res.user);
        onAuthenticated(res.user);
      } catch (err) {
        setPin('');
        const msg = err instanceof Error ? err.message : 'Login failed';
        setErrors({ form: msg });
      } finally {
        setBusy(false);
      }
    },
    [busy, onAuthenticated]
  );

  function handleKeypadDigit(digit: string) {
    if (busy || pin.length >= 4) return;
    setErrors({});
    const next = pin + digit;
    setPin(next);
    if (next.length === 4 && mode === 'unlock' && savedProfile) {
      void submitPinLogin(savedProfile.phone, next);
    }
  }

  function handleKeypadBackspace() {
    if (busy) return;
    setPin((p) => p.slice(0, -1));
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    const nextErrors: FieldErrors = {};
    const phoneErr = validatePhoneField(phone);
    if (phoneErr) nextErrors.phone = phoneErr;
    if (!pin) {
      nextErrors.pin = 'PIN is required.';
    } else if (!/^\d{4,6}$/.test(pin)) {
      nextErrors.pin = `PIN must be 4 to 6 digits (currently ${pin.length}).`;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    await submitPinLogin(phone, pin);
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    const nextErrors: FieldErrors = {};

    const trimmedName = name.trim();
    if (!trimmedName) {
      nextErrors.name = 'Full name is required.';
    } else if (trimmedName.length < 2) {
      nextErrors.name = 'Full name must be at least 2 characters.';
    }

    const phoneErr = validatePhoneField(phone);
    if (phoneErr) nextErrors.phone = phoneErr;

    if (!pin) {
      nextErrors.pin = 'PIN is required.';
    } else if (!/^\d{4,6}$/.test(pin)) {
      nextErrors.pin = `PIN must be 4 to 6 digits (currently ${pin.length}).`;
    }

    if (!confirmPin) {
      nextErrors.confirmPin = 'Please confirm your PIN.';
    } else if (pin !== confirmPin) {
      nextErrors.confirmPin = 'Confirmation PIN does not match the PIN above.';
    }

    let monthlyBudgetPaise: number | null = null;
    if (budgetInput.trim()) {
      const parsed = parseRupeesToPaise(budgetInput);
      if (!parsed) {
        nextErrors.budget = 'Enter a valid amount greater than ₹0 or leave blank.';
      } else {
        monthlyBudgetPaise = parsed;
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setBusy(true);
    setErrors({});
    try {
      const res = await api.register({
        name: trimmedName,
        phone: phone.trim(),
        pin,
        monthlyBudgetPaise,
        biometricEnabled: biometricAvailable && enableBiometricOnRegister,
      });
      authStorage.setSession(res.token, res.user);
      onAuthenticated(res.user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create profile';
      if (/mobile number/i.test(msg)) {
        setErrors({ phone: msg });
      } else if (/name/i.test(msg)) {
        setErrors({ name: msg });
      } else if (/pin/i.test(msg)) {
        setErrors({ pin: msg });
      } else if (/budget/i.test(msg)) {
        setErrors({ budget: msg });
      } else {
        setErrors({ form: msg });
      }
    } finally {
      setBusy(false);
    }
  }

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setErrors({});
    setPin('');
    setConfirmPin('');
    if (nextMode === 'login' && savedProfile) {
      setPhone(savedProfile.phone);
    } else if (nextMode === 'register') {
      setPhone('');
    }
  }

  const keypadKeys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div className="auth-shell">
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          marginBottom: 18,
        }}
      >
        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: 16,
            background: 'linear-gradient(135deg, #0f766e 0%, #115e59 100%)',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 10px 24px rgba(15, 118, 110, 0.28)',
            marginBottom: 10,
          }}
        >
          <Wallet size={25} />
        </div>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>ExpenseTracker</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
          {mode === 'unlock' && savedProfile
            ? `Welcome back, ${savedProfile.name}`
            : mode === 'register'
              ? 'Create your personal profile & PIN'
              : 'Sign in with your mobile number & PIN'}
        </p>
      </div>

      {/* Mode Switcher */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: savedProfile ? '1fr 1fr 1fr' : '1fr 1fr',
          gap: 6,
          padding: 4,
          background: 'var(--surface-muted)',
          borderRadius: 12,
          marginBottom: 14,
          flexShrink: 0,
        }}
      >
        {savedProfile && (
          <button
            type="button"
            onClick={() => switchMode('unlock')}
            style={{
              padding: '8px 6px',
              borderRadius: 9,
              border: 'none',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
              background: mode === 'unlock' ? 'var(--surface)' : 'transparent',
              color: mode === 'unlock' ? 'var(--text)' : 'var(--text-secondary)',
              boxShadow: mode === 'unlock' ? 'var(--shadow-sm)' : 'none',
            }}
          >
            PIN / Bio
          </button>
        )}
        <button
          type="button"
          onClick={() => switchMode('login')}
          style={{
            padding: '8px 6px',
            borderRadius: 9,
            border: 'none',
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
            background: mode === 'login' ? 'var(--surface)' : 'transparent',
            color: mode === 'login' ? 'var(--text)' : 'var(--text-secondary)',
            boxShadow: mode === 'login' ? 'var(--shadow-sm)' : 'none',
          }}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => switchMode('register')}
          style={{
            padding: '8px 6px',
            borderRadius: 9,
            border: 'none',
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
            background: mode === 'register' ? 'var(--surface)' : 'transparent',
            color: mode === 'register' ? 'var(--text)' : 'var(--text-secondary)',
            boxShadow: mode === 'register' ? 'var(--shadow-sm)' : 'none',
          }}
        >
          Create Profile
        </button>
      </div>

      <div className="card" style={{ padding: 18 }}>
        {mode === 'unlock' && savedProfile ? (
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '10px 12px',
                borderRadius: 12,
                background: 'var(--surface-muted)',
                marginBottom: 16,
              }}
            >
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 999,
                  background: 'var(--primary)',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 800,
                  fontSize: 16,
                }}
              >
                {savedProfile.name.slice(0, 1).toUpperCase()}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 700 }}>{savedProfile.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {savedProfile.phone}
                </div>
              </div>
              <Lock size={16} color="var(--text-muted)" />
            </div>

            <div style={{ textAlign: 'center', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
              Enter 4-digit PIN
            </div>

            {/* PIN Dots */}
            <div style={{ display: 'flex', justifyContent: 'center', gap: 14, margin: '14px 0 18px' }}>
              {[0, 1, 2, 3].map((idx) => {
                const filled = idx < pin.length;
                return (
                  <div
                    key={idx}
                    style={{
                      width: 15,
                      height: 15,
                      borderRadius: 999,
                      background: filled ? 'var(--primary)' : 'transparent',
                      border: `2px solid ${filled ? 'var(--primary)' : 'var(--border)'}`,
                      transition: 'all 0.12s ease',
                    }}
                  />
                );
              })}
            </div>

            {errors.form && (
              <div
                style={{
                  padding: '9px 12px',
                  borderRadius: 10,
                  background: 'var(--expense-soft)',
                  color: 'var(--expense)',
                  fontSize: 13,
                  marginBottom: 12,
                  textAlign: 'center',
                }}
              >
                {errors.form}
              </div>
            )}

            {/* Numeric PIN Keypad */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: 10,
                maxWidth: 260,
                margin: '0 auto',
              }}
            >
              {keypadKeys.map((k) => (
                <button
                  key={k}
                  type="button"
                  disabled={busy}
                  onClick={() => handleKeypadDigit(k)}
                  style={{
                    height: 52,
                    borderRadius: 14,
                    border: '1px solid var(--border)',
                    background: 'var(--bg)',
                    fontSize: 20,
                    fontWeight: 700,
                    color: 'var(--text)',
                    cursor: 'pointer',
                  }}
                >
                  {k}
                </button>
              ))}

              <button
                type="button"
                disabled={busy}
                onClick={handleFingerprintUnlock}
                title={
                  biometricAvailable
                    ? 'Unlock with Fingerprint'
                    : 'Fingerprint works on Android APK'
                }
                style={{
                  height: 52,
                  borderRadius: 14,
                  border: '1px solid var(--border)',
                  background: savedProfile.biometricEnabled && biometricAvailable ? 'var(--primary-soft)' : 'var(--surface)',
                  color: savedProfile.biometricEnabled && biometricAvailable ? 'var(--primary)' : 'var(--text-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <Fingerprint size={22} />
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => handleKeypadDigit('0')}
                style={{
                  height: 52,
                  borderRadius: 14,
                  border: '1px solid var(--border)',
                  background: 'var(--bg)',
                  fontSize: 20,
                  fontWeight: 700,
                  color: 'var(--text)',
                  cursor: 'pointer',
                }}
              >
                0
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleKeypadBackspace}
                aria-label="Backspace"
                style={{
                  height: 52,
                  borderRadius: 14,
                  border: '1px solid var(--border)',
                  background: 'var(--surface)',
                  color: 'var(--text-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <Delete size={20} />
              </button>
            </div>

            {savedProfile.biometricEnabled && (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ width: '100%', marginTop: 14 }}
                onClick={handleFingerprintUnlock}
                disabled={busy}
              >
                <Fingerprint size={17} />
                {biometricAvailable ? 'Unlock with Fingerprint' : 'Fingerprint (Android APK)'}
              </button>
            )}
          </div>
        ) : mode === 'login' ? (
          <form onSubmit={handleLoginSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                Mobile Number
              </label>
              <div style={{ position: 'relative' }}>
                <Phone
                  size={16}
                  style={{
                    position: 'absolute',
                    left: 12,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                  }}
                />
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  enterKeyHint="next"
                  onFocus={scrollInputIntoView}
                  className={`input-field ${errors.phone ? 'input-error' : ''}`}
                  style={{ paddingLeft: 36 }}
                  placeholder="10-digit mobile number"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (errors.phone) setErrors((prev) => ({ ...prev, phone: undefined }));
                  }}
                />
              </div>
              {errors.phone && <div className="field-error">{errors.phone}</div>}
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                4-Digit PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                enterKeyHint="done"
                onFocus={scrollInputIntoView}
                className={`input-field ${errors.pin ? 'input-error' : ''}`}
                placeholder="Enter your 4–6 digit PIN"
                value={pin}
                onChange={(e) => {
                  if (/^\d*$/.test(e.target.value)) {
                    setPin(e.target.value);
                    if (errors.pin) setErrors((prev) => ({ ...prev, pin: undefined }));
                  }
                }}
              />
              {errors.pin && <div className="field-error">{errors.pin}</div>}
            </div>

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

            <button type="submit" className="btn btn-primary" disabled={busy}>
              <ShieldCheck size={17} />
              {busy ? 'Signing in...' : 'Sign In with PIN'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegisterSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                Full Name
              </label>
              <input
                type="text"
                autoComplete="name"
                enterKeyHint="next"
                onFocus={scrollInputIntoView}
                className={`input-field ${errors.name ? 'input-error' : ''}`}
                placeholder="e.g., Vishnu Narayanan"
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
                Mobile Number
              </label>
              <input
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                enterKeyHint="next"
                onFocus={scrollInputIntoView}
                className={`input-field ${errors.phone ? 'input-error' : ''}`}
                placeholder="10-digit mobile number"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (errors.phone) setErrors((prev) => ({ ...prev, phone: undefined }));
                }}
              />
              {errors.phone && <div className="field-error">{errors.phone}</div>}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                  Set 4-Digit PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  enterKeyHint="next"
                  onFocus={scrollInputIntoView}
                  className={`input-field ${errors.pin ? 'input-error' : ''}`}
                  placeholder="4–6 digits"
                  value={pin}
                  onChange={(e) => {
                    if (/^\d*$/.test(e.target.value)) {
                      setPin(e.target.value);
                      if (errors.pin) setErrors((prev) => ({ ...prev, pin: undefined }));
                    }
                  }}
                />
                {errors.pin && <div className="field-error">{errors.pin}</div>}
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                  Confirm PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  enterKeyHint="next"
                  onFocus={scrollInputIntoView}
                  className={`input-field ${errors.confirmPin ? 'input-error' : ''}`}
                  placeholder="Repeat PIN"
                  value={confirmPin}
                  onChange={(e) => {
                    if (/^\d*$/.test(e.target.value)) {
                      setConfirmPin(e.target.value);
                      if (errors.confirmPin) setErrors((prev) => ({ ...prev, confirmPin: undefined }));
                    }
                  }}
                />
                {errors.confirmPin && <div className="field-error">{errors.confirmPin}</div>}
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                Monthly Spending Limit (Optional, ₹)
              </label>
              <input
                type="text"
                inputMode="decimal"
                enterKeyHint="done"
                onFocus={scrollInputIntoView}
                className={`input-field ${errors.budget ? 'input-error' : ''}`}
                placeholder="Leave blank to use monthly income"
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

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 12px',
                borderRadius: 12,
                background: 'var(--surface-muted)',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={enableBiometricOnRegister}
                onChange={(e) => setEnableBiometricOnRegister(e.target.checked)}
              />
              <Fingerprint size={17} color="var(--primary)" />
              <span>
                Enable Fingerprint Login{' '}
                {!biometricAvailable && (
                  <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>
                    (active on Android)
                  </span>
                )}
              </span>
            </label>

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

            <button type="submit" className="btn btn-primary" disabled={busy}>
              <UserPlus size={17} />
              {busy ? 'Creating profile...' : 'Create Profile & Continue'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
