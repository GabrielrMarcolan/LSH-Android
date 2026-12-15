// What the pinned feedback bar (Toast) shows, and when it goes away. Pure: no React, no timers of its own.

/** How long a message stays before it dismisses itself. */
export const TOAST_MS = 4000;

export type Feedback = { text: string; kind: 'error' | 'ok'; nonce: number };

/** A refusal (red) wins over a result (green); nothing = no bar. Pure: `nonce` is the feedback sequence
 *  (see bumpFeedback) the message was shown under, so the same text shown again has another key. */
export function feedback(error: string | null | undefined, notice: string | null | undefined, nonce = 0): Feedback | null {
  if (error) return { text: error, kind: 'error', nonce };
  if (notice) return { text: notice, kind: 'ok', nonce };
  return null;
}

// The feedback sequence: every time a store puts a non-empty `error` / `notice` (even the same text as before),
// it counts up, and the Toast shows it as a new message. Stores wrap their `set` with feedbackSet().
let feedbackSeq = 0;
const seqListeners = new Set<() => void>();
export const getFeedbackSeq = (): number => feedbackSeq;
export function subscribeFeedbackSeq(fn: () => void): () => void {
  seqListeners.add(fn);
  return () => { seqListeners.delete(fn); };
}
export function bumpFeedback(): void {
  feedbackSeq += 1;
  seqListeners.forEach((l) => l());
}

const speaks = (partial: unknown): boolean => {
  const p = partial as { error?: unknown; notice?: unknown } | null | undefined;
  return !!p && typeof p === 'object' && ((typeof p.error === 'string' && p.error !== '') || (typeof p.notice === 'string' && p.notice !== ''));
};

/** Wraps a zustand `set`: a partial state carrying a non-empty error / notice bumps the feedback sequence. */
export function feedbackSet<S extends (...args: any[]) => void>(raw: S): S {
  return ((partial: any, ...rest: any[]) => {
    if (typeof partial === 'function') {
      (raw as any)((state: unknown) => {
        const next = partial(state);
        if (speaks(next)) bumpFeedback();
        return next;
      }, ...rest);
      return;
    }
    if (speaks(partial)) bumpFeedback();
    (raw as any)(partial, ...rest);
  }) as S;
}

/** The red text of an action that failed: '' for a reset / sign-out (`resetCode`) or when the store already
 *  shows the refusal (`refused`); else the error's own text (unreachable, timeout, 500...), never green. */
export function actionFailure(e: unknown, refused: boolean, resetCode: string): string {
  if ((e as { code?: string } | null)?.code === resetCode || refused) return '';
  return (e as { message?: string } | null)?.message || 'Could not do that.';
}

/** The timer restarts only when the key changes: a new feedback() call (its nonce), even with the same text. */
export const toastKey = (fb: { text: string; kind: string; nonce?: number } | null): string =>
  (fb ? `${fb.kind}:${fb.nonce ?? 0}:${fb.text}` : '');

/** One dismiss timer: `restart` cancels the pending one and starts a new one; `cancel` drops it. */
export function createToastTimer<H>(
  setTimer: (fn: () => void, ms: number) => H,
  clearTimer: (handle: H) => void,
  ms: number = TOAST_MS,
) {
  let handle: H | undefined;
  let pending = false;
  const cancel = () => {
    if (pending) clearTimer(handle as H);
    pending = false;
    handle = undefined;
  };
  return {
    restart(fn: () => void) {
      cancel();
      handle = setTimer(() => { pending = false; handle = undefined; fn(); }, ms);
      pending = true;
    },
    cancel,
  };
}
