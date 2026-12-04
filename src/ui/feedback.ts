// What the pinned feedback bar (Toast) shows, and when it goes away. Pure: no React, no timers of its own.

/** How long a message stays before it dismisses itself. */
export const TOAST_MS = 4000;

/** A refusal (red) wins over a result (green); nothing = no bar. */
export function feedback(error: string | null | undefined, notice: string | null | undefined): { text: string; kind: 'error' | 'ok' } | null {
  if (error) return { text: error, kind: 'error' };
  if (notice) return { text: notice, kind: 'ok' };
  return null;
}

/** Same message = same key: the timer restarts only when the key changes (a new message). */
export const toastKey = (fb: { text: string; kind: string } | null): string => (fb ? `${fb.kind}:${fb.text}` : '');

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
