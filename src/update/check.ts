import { create } from 'zustand';
import Constants from 'expo-constants';
import * as link from '../native/link';
import { feedbackSet } from '../ui/feedback';

// Update check against the GitHub releases of the Android app. Any failure means "no update known".
export const UPDATE_REPO = 'GabrielrMarcolan/LSH-Android';

const APK = /^LSH-Android-(\d+\.\d+\.\d+)\.apk$/;

export async function latestRelease(fetchFn: typeof fetch = fetch, timeoutMs = 10000): Promise<{ version: string; apkUrl: string } | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchFn(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: ctl.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    const assets = Array.isArray(data?.assets) ? data.assets : [];
    for (const a of assets) {
      const m = APK.exec(String(a?.name ?? ''));
      if (m && typeof a.browser_download_url === 'string' && a.browser_download_url) {
        return { version: m[1], apkUrl: a.browser_download_url };
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** true when version a is strictly newer than b (numeric, dot-separated). */
export function isNewer(a: string, b: string): boolean {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return false;
}

export type Release = { version: string; apkUrl: string };

export const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
export const NOT_ALLOWED_TEXT = 'Allow LSH to install updates, then press UPDATE again.';
export const FAILED_TEXT = 'The update could not be downloaded. Try again later.';

export type CheckResult = 'available' | 'latest' | 'skipped' | 'unknown';

type UpdateState = {
  available: Release | null;
  /** When the last successful check finished (ms); null before the first. */
  checkedAt: number | null;
  downloading: boolean;
  progress: number;
  error: string | null;
  /** LATER pressed: the prompt stays hidden until the next start. */
  dismissed: boolean;
  set(a: Release | null): void;
  /** On start and on coming back to the foreground; `force` (MAIS) ignores the 6 h pause. Never throws, never errors. */
  checkForUpdate(force?: boolean, fetchFn?: typeof fetch, now?: number): Promise<CheckResult>;
  /** UPDATE: asks for the install permission, or downloads and opens Android's installer. */
  startUpdate(): Promise<void>;
  dismiss(): void;
  reset(): void;
};

let checking = false;

// App-wide, not per game: deliberately NOT part of session.ts resetStores (signing out must not hide an update).
export const useUpdate = create<UpdateState>((rawSet, get) => {
  const set = feedbackSet(rawSet);
  return {
    available: null,
    checkedAt: null,
    downloading: false,
    progress: 0,
    error: null,
    dismissed: false,
    set: (available) => set({ available }),
    async checkForUpdate(force = false, fetchFn = fetch, now = Date.now()) {
      const { checkedAt } = get();
      if (checking || (!force && checkedAt !== null && now - checkedAt < CHECK_EVERY_MS)) return 'skipped';
      checking = true;
      try {
        const r = await latestRelease(fetchFn);
        if (!r) return 'unknown'; // offline, rate limit or no APK asset: stay quiet, try again next time
        const mine = Constants.expoConfig?.version ?? '0.0.0';
        set({ checkedAt: now });
        if (isNewer(r.version, mine)) {
          set({ available: r });
          return 'available';
        }
        set({ available: null });
        return 'latest';
      } finally {
        checking = false;
      }
    },
    async startUpdate() {
      const { available, downloading } = get();
      if (!available || downloading) return;
      if (!link.canInstallPackages()) {
        set({ error: NOT_ALLOWED_TEXT });
        link.openInstallSettings();
        return;
      }
      set({ downloading: true, progress: 0, error: null });
      const sub = link.addUpdateProgressListener((p) => set({ progress: p }));
      try {
        await link.installApk(available.apkUrl);
      } catch {
        set({ error: FAILED_TEXT });
      } finally {
        sub.remove();
        set({ downloading: false });
      }
    },
    dismiss: () => set({ dismissed: true }),
    reset: () => set({ available: null, checkedAt: null, downloading: false, progress: 0, error: null, dismissed: false }),
  };
});
