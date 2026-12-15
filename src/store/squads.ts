// SQUADS and the join requests waiting for the signed-in player to review, kept fresh by the `map` live
// event (the server publishes squad changes on it). The server decides who may create / review; a refusal
// (400/403) only sets `error`.
import { feedbackSet } from '../ui/feedback';
import { create } from 'zustand';
import * as api from '../api/map';
import type { Squad, SquadRequest } from '../api/map';
import { LshError } from '../api/client';
import { RESET_CODE } from './resources';

export { RESET_CODE };
type Frame = { id?: number; type: string; data?: any };
export type SquadArea = 'squads' | 'requests';

type SquadsState = {
  squads: Squad[] | null;
  requests: SquadRequest[] | null;
  error: string | null;
  loadErrors: Record<SquadArea, string | null>;
  loadSquads(): Promise<void>;
  loadRequests(): Promise<void>;
  release(areas: SquadArea[]): void;
  clearError(): void;
  /** Returns the new squad's id. */
  create(name: string, memberIds: number[], leaderId: number): Promise<number>;
  join(squadId: number, text: string): Promise<void>;
  review(requestId: number, accept: boolean): Promise<void>;
  refresh(): Promise<void>;
  onEvent(frame: Frame | string): Promise<void>;
  reset(): void;
};

let generation = 0;
let refreshing: Promise<void> | null = null;
let refreshAgain = false;
let queue: Promise<unknown> = Promise.resolve();
let queued = 0;
let want: Record<SquadArea, boolean> = { squads: false, requests: false };

const codeOf = (e: unknown): string | undefined => (e as { code?: string } | null)?.code;
const isRuleRefusal = (e: unknown): e is LshError => codeOf(e) === 'forbidden' || codeOf(e) === 'invalid';

const initial = {
  squads: null as Squad[] | null,
  requests: null as SquadRequest[] | null,
  error: null as string | null,
  loadErrors: { squads: null, requests: null } as Record<SquadArea, string | null>,
};

export const useSquads = create<SquadsState>((rawSet, get) => {
  const set = feedbackSet(rawSet);
  function readFailed(gen: number, e: unknown, shown: boolean, area: SquadArea): void {
    if (gen !== generation || shown) return;
    const text = isRuleRefusal(e) ? e.message : `Could not load the ${area === 'squads' ? 'squads' : 'join requests'}.`;
    set((s) => ({ loadErrors: { ...s.loadErrors, [area]: text } }));
  }
  function readOk(area: SquadArea): void {
    if (get().loadErrors[area] !== null) set((s) => ({ loadErrors: { ...s.loadErrors, [area]: null } }));
  }

  async function refreshOnce(gen: number): Promise<void> {
    const done = <T,>(p: Promise<T>, apply: (v: T) => void, area: SquadArea, shown: () => boolean) =>
      p.then((v) => {
        if (gen !== generation) return;
        apply(v);
        readOk(area);
      }, (e) => readFailed(gen, e, shown(), area));
    await Promise.all([
      want.squads ? done(api.squads(), (v) => set({ squads: v }), 'squads', () => get().squads !== null) : null,
      want.requests ? done(api.squadRequests(), (v) => set({ requests: v }), 'requests', () => get().requests !== null) : null,
    ]);
  }

  function enqueue<T>(run: () => Promise<T>): Promise<T> {
    const gen = generation;
    queued += 1;
    const task = async (): Promise<T> => {
      try {
        if (gen !== generation) throw new LshError(RESET_CODE, 'Signed out.');
        return await run();
      } catch (e) {
        if (gen === generation && isRuleRefusal(e)) set({ error: e.message });
        throw e;
      } finally {
        if (gen === generation) {
          queued -= 1;
          if (queued === 0) void get().refresh();
        }
      }
    };
    const p = queue.then(task, task);
    queue = p.catch(() => {});
    return p;
  }

  return {
    ...initial,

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
            await refreshOnce(gen);
          } while (refreshAgain && gen === generation);
        } finally {
          if (refreshing === p) { refreshing = null; refreshAgain = false; }
        }
      })();
      refreshing = p;
      return p;
    },

    async loadSquads() { want.squads = true; await get().refresh(); },
    async loadRequests() { want.requests = true; await get().refresh(); },
    release(areas) { for (const a of areas) want[a] = false; },

    clearError() {
      if (get().error !== null) set({ error: null });
    },

    create: (name, memberIds, leaderId) => enqueue(() => api.squadCreate(name, memberIds, leaderId)),
    join: (squadId, text) => enqueue(() => api.squadJoin(squadId, text)),
    review: (requestId, accept) => enqueue(() => api.squadReview(requestId, accept)),

    async onEvent(frame) {
      let f: Frame;
      if (typeof frame === 'string') {
        try { f = JSON.parse(frame); } catch { return; }
      } else {
        f = frame;
      }
      if (f?.type === 'map' || f?.type === 'resync') await get().refresh();
    },

    reset() {
      generation += 1;
      refreshing = null;
      refreshAgain = false;
      queue = Promise.resolve();
      queued = 0;
      want = { squads: false, requests: false };
      set({ ...initial });
    },
  };
});
