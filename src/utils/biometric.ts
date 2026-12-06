import { Capacitor, registerPlugin } from '@capacitor/core';

interface BiometricAuthPlugin {
  isAvailable(): Promise<{ available: boolean; statusCode?: number }>;
  authenticate(options?: {
    title?: string;
    subtitle?: string;
    negativeText?: string;
  }): Promise<{ success: boolean; error?: string; code?: number }>;
}

const BiometricAuth = registerPlugin<BiometricAuthPlugin>('BiometricAuth');

export async function isFingerprintAvailable(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const res = await BiometricAuth.isAvailable();
    return Boolean(res.available);
  } catch {
    return false;
  }
}

export async function authenticateFingerprint(
  subtitle = 'Scan your fingerprint to unlock ExpenseTracker'
): Promise<{ success: boolean; error?: string }> {
  if (!Capacitor.isNativePlatform()) {
    return { success: false, error: 'Fingerprint unlock is only available on Android devices.' };
  }
  try {
    return await BiometricAuth.authenticate({
      title: 'Unlock ExpenseTracker',
      subtitle,
      negativeText: 'Use PIN',
    });
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Fingerprint authentication failed',
    };
  }
}
