// The GM's Discord webhooks (set / not set per channel, never a URL) and the caller's own Discord link (code +
// poll). A webhook URL passes through saveWebhooks() and is never kept in this store. The poll asks `me/discord`
// every 5 s for 10 minutes, until linked, and stops on reset (sign-out) or when the screen stops it.
import { feedbackSet } from '../ui/feedback';
import { create } from 'zustand';
import * as api from '../api/discord';
import type { LinkCode, WebhookStatus, WebhookValues } from '../api/discord';
import { LINKED_TEXT, LINK_POLL_CHECKS, LINK_POLL_MS, UNLINKED_TEXT, webhookSavedText } from '../discord/format';
import { useSheets } from './sheets';

type State = {
  webhooks: WebhookStatus | null;
  linked: boolean | null;
  code: LinkCode | null;
  error: string | null;
  notice: string | null;
  loadWebhooks(): Promise<void>;
  /** The URLs in `values` are sent once and not kept. */
  saveWebhooks(values: Omit<WebhookValues, 'test'>, test: boolean): Promise<void>;
  loadLink(): Promise<void>;
  getCode(): Promise<void>;
  unlink(): Promise<void>;
  stopPolling(): void;
  clearError(): void;
  setNotice(text: string | null): void;
  onEvent(frame: { type?: string } | string): Promise<void>;
  reset(): void;
};

let generation = 0;
let timer: ReturnType<typeof setInterval> | null = null;
// when the shown code was issued (ms): coming back to the tab resumes the poll for what is left of its window
let codeAt = 0;
const initial = { webhooks: null as WebhookStatus | null, linked: null as boolean | null, code: null as LinkCode | null, error: null as string | null, notice: null as string | null };
const messageOf = (e: unknown) => (e as { message?: string } | null)?.message || 'Could not reach the PC.';

export const useDiscord = create<State>((rawSet, get) => {
  const set = feedbackSet(rawSet);
  function stop() { if (timer !== null) { clearInterval(timer); timer = null; } }
  function startPolling(checksLeft = LINK_POLL_CHECKS) {
    stop();
    const gen = generation;
    let checks = checksLeft;
    timer = setInterval(() => {
      checks -= 1;
      if (checks <= 0 || gen !== generation) { stop(); return; }
      api.linkStatus().then((linked) => {
        if (gen !== generation || timer === null) return;
        if (linked) {
          stop();
          set({ linked: true, code: null, notice: LINKED_TEXT });
          void useSheets.getState().refresh();
        }
      }, () => { /* (the next tick tries again) */ });
    }, LINK_POLL_MS);
  }

  return {
    ...initial,
    async loadWebhooks() {
      const gen = generation;
      const webhooks = await api.webhooks();
      if (gen === generation) set({ webhooks });
    },
    async saveWebhooks(values, test) {
      const gen = generation;
      try {
        const r = await api.saveWebhooks({ ...values, ...(test ? { test: true } : {}) });
        if (gen === generation) set({ webhooks: r.status, notice: webhookSavedText(test, r.sent) });
      } catch (e) {
        if (gen === generation) {
          set({ error: messageOf(e) });
          await get().loadWebhooks().catch(() => { /* (the error above stays) */ });     // a refused write: read again what is true
        }
        throw e;
      }
    },
    async loadLink() {
      const gen = generation;
      const linked = await api.linkStatus();
      if (gen !== generation) return;
      set({ linked, ...(linked ? { code: null } : {}) });
      // coming back to the tab with a code still shown: the check restarts (until linked or the code's window is over)
      if (!linked && get().code && timer === null) {
        const left = LINK_POLL_CHECKS - Math.floor((Date.now() - codeAt) / LINK_POLL_MS);
        if (left > 0) startPolling(left);
      }
    },
    async getCode() {
      const gen = generation;
      try {
        const code = await api.linkCode();
        if (gen !== generation) return;
        codeAt = Date.now();
        set({ code, linked: false });
        startPolling();
      } catch (e) {
        if (gen === generation) {
          set({ error: messageOf(e) });
          await get().loadLink().catch(() => { /* (the error above stays) */ });
        }
        throw e;
      }
    },
    async unlink() {
      const gen = generation;
      try {
        await api.unlink();
        if (gen !== generation) return;
        stop();
        set({ linked: false, code: null, notice: UNLINKED_TEXT });
        void useSheets.getState().refresh();
      } catch (e) {
        if (gen === generation) {
          set({ error: messageOf(e) });
          await get().loadLink().catch(() => { /* (the error above stays) */ });
        }
        throw e;
      }
    },
    stopPolling: stop,
    clearError() { if (get().error !== null) set({ error: null }); },
    setNotice(text) { set({ notice: text }); },
    async onEvent(frame) {
      let f: { type?: string } | null;
      if (typeof frame === 'string') { try { f = JSON.parse(frame); } catch { return; } } else f = frame;
      if (f?.type !== 'resync') return;
      const s = get();
      await Promise.all([s.webhooks ? s.loadWebhooks() : null, s.linked !== null ? s.loadLink() : null].map((p) => p?.catch(() => {})));
    },
    reset() {
      generation += 1;
      stop();
      set({ ...initial });
    },
  };
});
