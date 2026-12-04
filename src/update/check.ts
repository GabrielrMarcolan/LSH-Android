import { create } from 'zustand';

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

// Shared between the root layout (checks once at start) and MAIS (shows the line).
export const useUpdate = create<{ available: { version: string; apkUrl: string } | null; set(a: { version: string; apkUrl: string } | null): void }>((set) => ({
  available: null,
  set: (available) => set({ available }),
}));
