import { Capacitor, registerPlugin } from '@capacitor/core';

export const SOUND_NOTIFY_KEY = 'expense_tracker_sound_notify';

interface LocalNotifyPlugin {
  requestPermission(): Promise<{ granted: boolean }>;
  show(options: { id?: number; title: string; body: string }): Promise<{
    shown: boolean;
    customSound?: boolean;
    reason?: string;
  }>;
  watchAiJob(options: { apiUrl: string; token: string; jobId: number }): Promise<{
    watching: boolean;
  }>;
}

const LocalNotify = registerPlugin<LocalNotifyPlugin>('LocalNotify');

export function isSoundNotificationsEnabled(): boolean {
  return localStorage.getItem(SOUND_NOTIFY_KEY) !== 'false';
}

function playWebChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playNote = (freq: number, startOffset: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.14, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur + 0.02);
    };

    playNote(880, 0, 0.14);
    playNote(1174.66, 0.12, 0.22);
  } catch {
    // ignore audio autoplay restrictions
  }
}

export async function requestAppNotificationPermission(): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await LocalNotify.requestPermission();
      return res.granted;
    } catch {
      return false;
    }
  }
  if (typeof Notification === 'undefined') return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  const perm = await Notification.requestPermission();
  return perm === 'granted';
}

export async function sendAppNotification(options: {
  id?: number;
  title: string;
  body: string;
  force?: boolean;
}): Promise<{ shown: boolean; customSound?: boolean }> {
  if (!options.force && !isSoundNotificationsEnabled()) {
    return { shown: false };
  }

  if (Capacitor.isNativePlatform()) {
    try {
      return await LocalNotify.show({
        id: options.id,
        title: options.title,
        body: options.body,
      });
    } catch {
      return { shown: false };
    }
  }

  playWebChime();
  if (typeof Notification !== 'undefined') {
    if (Notification.permission === 'default') {
      await Notification.requestPermission().catch(() => 'denied');
    }
    if (Notification.permission === 'granted') {
      new Notification(options.title, { body: options.body });
      return { shown: true };
    }
  }
  return { shown: true };
}

export async function watchAiJobInBackground(jobId: number, token: string | null) {
  if (!Capacitor.isNativePlatform() || !token || !jobId) return;
  const apiUrl = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
  if (!apiUrl) return;
  try {
    await LocalNotify.watchAiJob({ apiUrl, token, jobId });
  } catch {
    // ignore native watcher errors
  }
}
