import { create } from 'zustand';
import Constants from 'expo-constants';
import * as link from '../native/link';
import { feedbackSet } from '../ui/feedback';

// Update check against the GitHub releases of the Android app. Any failure means "no update known".
export const UPDATE_REPO = 'GabrielrMarcolan/LSH-Android';

/** Only assets of this repo's releases are ever offered or downloaded (redirect hops are checked natively). */
export const DOWNLOAD_PREFIX = `https://github.com/${UPDATE_REPO}/releases/download/`;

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
      if (m && typeof a.browser_download_url === 'string' && a.browser_download_url.startsWith(DOWNLOAD_PREFIX)) {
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
export const CANCELLED_TEXT = 'Update cancelled.';
export const INSTALL_FAILED_TEXT = 'The update could not be installed.';
export const KEEP_OPEN_TEXT = 'Keep LSH open until the install prompt appears.';
export const BACKOFF_MS = 15 * 60 * 1000;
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
  /** The app came back to the foreground: shows a held-back install prompt, else checks (unless checked lately). */
  onForeground(): void;
  /** UPDATE: asks for the install permission, or downloads and opens Android's installer. */
  startUpdate(): Promise<void>;
  dismiss(): void;
  reset(): void;
};

let inFlight: Promise<CheckResult> | null = null;
let failedAt: number | null = null;
let resultSub: { remove(): void } | null = null;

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
    checkForUpdate(force = false, fetchFn = fetch, now = Date.now()) {
      // a forced check (MAIS) during one in flight waits for it and reports its result
      if (inFlight) return force ? inFlight : Promise.resolve('skipped' as CheckResult);
      const { checkedAt } = get();
      if (!force && checkedAt !== null && now - checkedAt < CHECK_EVERY_MS) return Promise.resolve('skipped' as CheckResult);
      if (!force && failedAt !== null && now - failedAt < BACKOFF_MS) return Promise.resolve('skipped' as CheckResult);
      const run = (async (): Promise<CheckResult> => {
        const r = await latestRelease(fetchFn);
        if (!r) { failedAt = now; return 'unknown'; } // offline, rate limit or no APK asset: quiet, back off 15 min
        failedAt = null;
        const mine = Constants.expoConfig?.version ?? '0.0.0';
        set({ checkedAt: now });
        if (isNewer(r.version, mine)) {
          set({ available: r });
          return 'available';
        }
        set({ available: null });
        return 'latest';
      })().finally(() => { inFlight = null; });
      inFlight = run;
      return run;
    },
    onForeground() {
      if (link.resumePendingInstall()) return;
      void get().checkForUpdate();
    },
    async startUpdate() {
      const { available, downloading } = get();
      if (!available || downloading) return;
      if (!link.canInstallPackages()) {
        set({ error: NOT_ALLOWED_TEXT });
        link.openInstallSettings();
        return;
      }
      if (!available.apkUrl.startsWith(DOWNLOAD_PREFIX)) { set({ error: FAILED_TEXT }); return; }
      resultSub?.remove();
      set({ downloading: true, progress: 0, error: null });
      const sub = link.addUpdateProgressListener((p) => set({ progress: p }));
      try {
        await link.installApk(available.apkUrl);
        // Android's end result: a cancel or a refusal (signature, downgrade...) shows a message; UPDATE stays
        resultSub = link.addUpdateResultListener((status) => {
          resultSub?.remove();
          resultSub = null;
          if (status === 'SUCCESS') return;
          set({ error: status === 'ABORTED' ? CANCELLED_TEXT : INSTALL_FAILED_TEXT });
        });
      } catch {
        set({ error: FAILED_TEXT });
      } finally {
        sub.remove();
        set({ downloading: false });
      }
    },
    dismiss: () => set({ dismissed: true }),
    reset: () => { failedAt = null; resultSub?.remove(); resultSub = null; set({ available: null, checkedAt: null, downloading: false, progress: 0, error: null, dismissed: false }); },
  };
});
