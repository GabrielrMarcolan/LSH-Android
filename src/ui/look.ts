import { colors } from '../theme';

const ACRONYMS = new Set(['GM', 'HP', 'LSH', 'PC', 'BP', 'ID', 'QR', 'SAN', 'XP', 'AP', 'DM', 'OK', 'URL', 'PIN', 'API', 'NPC', 'FV', 'D&D']);

/** All-caps labels (every cased letter uppercase) become sentence case, keeping known acronyms; anything else is returned as is. */
export function displayLabel(s: string): string {
  if (!s) return s;
  if (s !== s.toUpperCase() || s === s.toLowerCase()) return s;
  let first = true;
  return s.toLowerCase().replace(/[\p{L}\p{N}&]+/gu, (w) => {
    const up = w.toUpperCase();
    if (ACRONYMS.has(up)) { first = false; return up; }
    if (first && w !== w.toUpperCase()) {
      first = false;
      return w.charAt(0).toUpperCase() + w.slice(1);
    }
    return w;
  });
}

/** current/max as 0..1; anything that is not a finite number, or max <= 0, gives 0. */
export function meterFraction(current: unknown, max: unknown): number {
  if (typeof current !== 'number' || typeof max !== 'number') return 0;
  if (!Number.isFinite(current) || !Number.isFinite(max) || max <= 0) return 0;
  return Math.min(1, Math.max(0, current / max));
}

export function meterColor(f: number): string {
  if (f >= 0.5) return colors.accent;
  if (f >= 0.25) return colors.warning;
  return colors.error;
}
