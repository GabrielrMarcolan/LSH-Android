// The RESEARCH tree, kept fresh by the `resources` live event. Every node's status and why it cannot be
// started come from the server; a start refused for a missing choice (400) keeps the screen and only
// shows the server's message.
import { feedbackSet } from '../ui/feedback';
import { create } from 'zustand';
import * as api from '../api/resources';
import type { ResearchState } from '../api/resources';
import { LshError } from '../api/client';
import { RESET_CODE } from './resources';

type Frame = { id?: number; type: string; data?: any };

type ResearchStore = {
  state: ResearchState | null;
  error: string | null;
  load(): Promise<void>;
  /** The screen lost focus: a `resources` event no longer re-reads the tree (focus reloads it). */
  release(): void;
  clearError(): void;
  /** `choice`: the attribute / power a node asks for. Serial, so repeated taps keep their order. */
  start(nodeKey: string, choice?: string): Promise<any>;
  setChoice(nodeKey: string, choice: string): Promise<any>;
  refresh(): Promise<void>;
  onEvent(frame: Frame | string): Promise<void>;
  reset(): void;
};

let generation = 0;
let refreshing: Promise<void> | null = null;
let refreshAgain = false;
let queue: Promise<unknown> = Promise.resolve();
let wanted = false;
let loadError: string | null = null;

const isRuleRefusal = (e: unknown): e is Error & { code: string } => {
  const c = (e as { code?: string } | null)?.code;
  return c === 'forbidden' || c === 'invalid';
};

export const useResearch = create<ResearchStore>((rawSet, get) => {
  const set = feedbackSet(rawSet);
  async function once(gen: number): Promise<void> {
    try {
      const s = await api.research();
      if (gen !== generation) return;
      set((cur) => ({ state: s, error: loadError !== null && cur.error === loadError ? null : cur.error }));
      loadError = null;
    } catch (e) {
      if (gen === generation && get().state === null) {
        loadError = isRuleRefusal(e) ? e.message : 'Could not load the research.';
        set({ error: loadError });
      }
    }
  }

  function serial<T>(run: () => Promise<T>): Promise<T> {
    const gen = generation;
    const task = async (): Promise<T> => {
      // queued before a reset / sign-out: rejects with code RESET_CODE ('reset'), which screens ignore
      if (gen !== generation) throw new LshError(RESET_CODE, 'Signed out.');
      let out: T;
      try {
        out = await run();
      } catch (e) {
        if (gen === generation && isRuleRefusal(e)) set({ error: e.message });
        throw e;
      }
      if (gen === generation) await get().refresh();
      return out;
    };
    const p = queue.then(task, task);
    queue = p.catch(() => {});
    return p;
  }

  return {
    state: null,
    error: null,

    refresh() {
      if (refreshing) {
        refreshAgain = true;
        return refreshing;
      }
      const gen = generation;
      let p!: Promise<void>;
      p = (async () => {
        try {
          do {
            refreshAgain = false;
            await once(gen);
          } while (refreshAgain && gen === generation);
        } finally {
          if (refreshing === p) { refreshing = null; refreshAgain = false; }
        }
      })();
      refreshing = p;
      return p;
    },

    async load() { wanted = true; await get().refresh(); },
    release() { wanted = false; },
    clearError() { if (get().error !== null) set({ error: null }); },
    start: (nodeKey, choice) => serial(() => api.researchStart(nodeKey, choice)),
    setChoice: (nodeKey, choice) => serial(() => api.researchChoice(nodeKey, choice)),

    async onEvent(frame) {
      let f: Frame;
      if (typeof frame === 'string') {
        try { f = JSON.parse(frame); } catch { return; }
      } else {
        f = frame;
      }
      if ((f?.type === 'resources' || f?.type === 'resync') && wanted) await get().refresh();
    },

    reset() {
      generation += 1;
      refreshing = null;
      refreshAgain = false;
      queue = Promise.resolve();
      wanted = false;
      loadError = null;
      set({ state: null, error: null });
    },
  };
});
