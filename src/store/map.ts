// The operations map, its action log and the running operation, kept fresh by the `map` live event. The
// server decides everything (fog of war, BP, who may act, manual-recon availability); this only mirrors it.
// A refusal (400/403) keeps the screen as it was and only sets `error`. The map image is fetched by stamp,
// kept on disk, and NEVER blocks the map data: the map shows without it until it arrives.
import { feedbackSet } from '../ui/feedback';
import { create } from 'zustand';
import * as api from '../api/map';
import type { ActionHistory, MapActionCode, MapActionResult, MapState } from '../api/map';
import { LshError } from '../api/client';
import { adoptImage, deleteImage, writeImage } from '../map/imageCache';
import { RESET_CODE } from './resources';

export { RESET_CODE };
type Frame = { id?: number; type: string; data?: any };
export type MapArea = 'map' | 'history';

type MapStoreState = {
  map: MapState | null;
  history: ActionHistory | null;
  /** file:// URI of the cached map image (null = none yet / none set) and the stamp it was saved under. */
  imageUri: string | null;
  imageStamp: string | null;
  selectedPlotId: number | null;
  /** What the last map action said (result, announced). */
  lastAction: MapActionResult | null;
  error: string | null;
  loadErrors: Record<MapArea, string | null>;
  loadMap(): Promise<void>;
  loadHistory(): Promise<void>;
  /** A screen lost focus: a `map` event no longer re-reads its areas. What is loaded stays. */
  release(areas: MapArea[]): void;
  /** Select (or clear) a plot; the manual-recon availability comes back with the map re-read. */
  selectPlot(plotId: number | null): Promise<void>;
  clearError(): void;
  /** Actions are sent one by one, in order; one refused does not stop the ones behind it. */
  perform(action: MapActionCode, plotId?: number, success?: boolean): Promise<MapActionResult>;
  joinOperation(operationId: number, text: string): Promise<void>;
  leaveOperation(): Promise<void>;
  refresh(): Promise<void>;
  onEvent(frame: Frame | string): Promise<void>;
  reset(): void;
};

let generation = 0;
let refreshing: Promise<void> | null = null;
let refreshAgain = false;
let queue: Promise<unknown> = Promise.resolve();
let queued = 0;
let imageRunning = false;
let want: Record<MapArea, boolean> = { map: false, history: false };

const codeOf = (e: unknown): string | undefined => (e as { code?: string } | null)?.code;
const isRuleRefusal = (e: unknown): e is LshError => codeOf(e) === 'forbidden' || codeOf(e) === 'invalid';

const initial = {
  map: null as MapState | null,
  history: null as ActionHistory | null,
  imageUri: null as string | null,
  imageStamp: null as string | null,
  selectedPlotId: null as number | null,
  lastAction: null as MapActionResult | null,
  error: null as string | null,
  loadErrors: { map: null, history: null } as Record<MapArea, string | null>,
};

export const useMap = create<MapStoreState>((rawSet, get) => {
  const set = feedbackSet(rawSet);
  function readFailed(gen: number, e: unknown, shown: boolean, area: MapArea): void {
    if (gen !== generation || shown) return;
    const text = isRuleRefusal(e) ? e.message : `Could not load the ${area === 'map' ? 'map' : 'action log'}.`;
    set((s) => ({ loadErrors: { ...s.loadErrors, [area]: text } }));
  }
  function readOk(area: MapArea): void {
    if (get().loadErrors[area] !== null) set((s) => ({ loadErrors: { ...s.loadErrors, [area]: null } }));
  }

  /** Brings the cached image in line with the map's stamp, in the background (one run at a time). */
  async function syncImage(gen: number): Promise<void> {
    if (imageRunning) return; // the running one re-checks the stamp before it ends
    imageRunning = true;
    try {
      for (let round = 0; round < 4 && gen === generation; round++) {
        const wanted = get().map?.image_stamp ?? '';
        let { imageUri, imageStamp } = get();
        if (!imageUri) { // first look of this session: a file saved by an earlier one may be the very image
          const adopted = adoptImage(wanted);
          if (adopted) {
            set({ imageUri: adopted, imageStamp: wanted });
            return;
          }
        }
        if (!wanted) {
          if (imageUri) { deleteImage(imageUri); set({ imageUri: null, imageStamp: null }); }
          return;
        }
        if (imageUri && imageStamp === wanted) return; // already have it: never download it again
        const got = await api.mapImage(imageUri ? imageStamp : null);
        if (gen !== generation) return;
        if (got.unchanged && imageUri) {
          set({ imageStamp: got.stamp });
        } else if (got.image_b64) {
          const uri = await writeImage(got.stamp, got.image_b64, got.mime);
          if (gen !== generation) return; // (the file stays: it is a valid cache entry the new session may adopt)
          const old = get().imageUri;
          set({ imageUri: uri, imageStamp: got.stamp });
          if (old && old !== uri) deleteImage(old);
        } else {
          if (imageUri) deleteImage(imageUri);
          set({ imageUri: null, imageStamp: null });
          return;
        }
      }
    } catch {
      /* the map shows without the image; the next map event tries again */
    } finally {
      if (gen === generation) imageRunning = false; // an old run must not clear a new run's flag
    }
  }

  async function loadMapOnce(gen: number): Promise<void> {
    const plot = get().selectedPlotId;
    try {
      const m = await api.map(plot);
      if (gen !== generation) return;
      if (get().selectedPlotId !== plot) { refreshAgain = true; return; } // selection moved on meanwhile
      set({ map: m });
      readOk('map');
      void syncImage(gen); // not awaited: the image never holds the map back
    } catch (e) {
      if (gen !== generation) return;
      if (plot !== null && codeOf(e) === 'invalid' && get().selectedPlotId === plot) {
        set({ selectedPlotId: null }); // that plot is gone for this player: back to no selection
        refreshAgain = true;
        return;
      }
      readFailed(gen, e, get().map !== null, 'map');
    }
  }

  async function refreshOnce(gen: number): Promise<void> {
    const done = <T,>(p: Promise<T>, apply: (v: T) => void, area: MapArea, shown: () => boolean) =>
      p.then((v) => {
        if (gen !== generation) return;
        apply(v);
        readOk(area);
      }, (e) => readFailed(gen, e, shown(), area));
    await Promise.all([
      want.map ? loadMapOnce(gen) : null,
      want.history ? done(api.mapHistory(), (v) => set({ history: v }), 'history', () => get().history !== null) : null,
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

    async loadMap() { want.map = true; await get().refresh(); },
    async loadHistory() { want.history = true; await get().refresh(); },
    release(areas) { for (const a of areas) want[a] = false; },

    async selectPlot(plotId) {
      if (get().selectedPlotId === plotId) return;
      set({ selectedPlotId: plotId });
      if (want.map) await get().refresh();
    },

    clearError() {
      if (get().error !== null) set({ error: null });
    },

    perform: (action, plotId, success) => enqueue(async () => {
      const gen = generation;
      const r = await api.mapAction(action, plotId, success);
      if (gen === generation) set({ lastAction: r });
      return r;
    }),
    joinOperation: (operationId, text) => enqueue(() => api.operationJoin(operationId, text)),
    leaveOperation: () => enqueue(() => api.operationLeave()),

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
      imageRunning = false;
      want = { map: false, history: false };
      set({ ...initial }); // (the image file stays on disk: the next session adopts it by stamp)
    },
  };
});
