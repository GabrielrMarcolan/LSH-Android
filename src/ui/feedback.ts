// What the pinned feedback bar (Toast) shows, and when it goes away. Pure: no React, no timers of its own.

/** How long a message stays before it dismisses itself. */
export const TOAST_MS = 4000;

export type Feedback = { text: string; kind: 'error' | 'ok'; nonce: number };

let nonceCounter = 0;

/** A refusal (red) wins over a result (green); nothing = no bar. Every call gets its own `nonce`, so an
 *  identical repeat of a message is a new message (the Toast memoizes the call, so a re-render is not one). */
export function feedback(error: string | null | undefined, notice: string | null | undefined): Feedback | null {
  nonceCounter += 1;
  if (error) return { text: error, kind: 'error', nonce: nonceCounter };
  if (notice) return { text: notice, kind: 'ok', nonce: nonceCounter };
  return null;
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
