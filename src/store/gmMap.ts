// The GM's map and the operation screens: every plot with its real owner, VIEW AS PLAYER, the open plot's menu,
// the plot writes, the undo stack and the operation form / join requests, kept fresh by the `map` live event.
// The PC decides everything (what each menu entry does, every refusal); this only mirrors it and sends the GM's taps.
// Lessons of 7b-1/7b-2, kept here: write() surfaces EVERY failure in `error` (a refusal, a timeout, an unreachable
// PC); a refused write re-reads what is on screen so what vanished on the PC goes back; screens never clear the
// shared error on unmount. The undo stack is the server's own snapshots (newest first, 20 at most as the PC),
// per signed-in session, never persisted.
import { feedbackSet } from '../ui/feedback';
import { create } from 'zustand';
import * as api from '../api/gmMap';
import type {
  ActionBody, GmMapState, OperationData, OwnerResult, PlayerView, PlotDetail, PlotSnapshot, StartResult, StartValues,
} from '../api/gmMap';
import { LshError } from '../api/client';
import { RESET_CODE } from './resources';
import { useMap } from './map';

export { RESET_CODE };
export const PLOT_GONE_TEXT = 'That territory is no longer on the map.';
export const UNDO_MAX = 20;
type Frame = { id?: number; type: string; data?: any };
const EVENTS = ['map', 'resync'];

export type MapView = 'gm' | 'player';
export type UndoEntry = { plotId: number; name: string; what: string; snapshot: PlotSnapshot };

type GmMapStore = {
  map: GmMapState | null;
  view: MapView;
  player: PlayerView | null;
  /** The plot whose sheet is open (its menu comes with `detail`). */
  detailId: number | null;
  detail: PlotDetail | null;
  op: OperationData | null;
  /** The server's snapshots of the GM's last plot changes, newest first. */
  undo: UndoEntry[];
  error: string | null;
  notice: string | null;
  loadError: string | null;
  loadMap(): Promise<void>;
  /** The map screen is on screen (a `map` event re-reads it) or not. */
  watchMap(on: boolean): void;
  loadOperation(): Promise<void>;
  watchOperation(on: boolean): void;
  setView(view: MapView): Promise<void>;
  openPlot(id: number | null): Promise<void>;
  refresh(): Promise<void>;
  clearError(): void;
  setNotice(text: string | null): void;
  createPlot(points: number[][]): Promise<number>;
  saveBoundary(id: number, points: number[][]): Promise<void>;
  saveStyle(id: number, values: { name?: string; color?: string }): Promise<void>;
  setOwner(id: number, owner: string, announce: boolean): Promise<OwnerResult>;
  setNeighbours(id: number, ids: number[]): Promise<void>;
  deletePlot(id: number): Promise<void>;
  runAction(id: number, body: ActionBody): Promise<any>;
  undoLast(): Promise<void>;
  addColor(color: string, name?: string): Promise<void>;
  removeColor(id: number): Promise<void>;
  setMapImage(imageB64: string): Promise<void>;
  battleFromMission(plotId: number): Promise<number>;
  startOperation(values: StartValues): Promise<StartResult>;
  closeOperation(): Promise<void>;
  answerRequest(id: number, approve: boolean): Promise<void>;
  onEvent(frame: Frame | string): Promise<void>;
  reset(): void;
};

let generation = 0;
let refreshing: Promise<void> | null = null;
let refreshAgain = false;
let watching = { map: false, op: false };

const codeOf = (e: unknown): string | undefined => (e as { code?: string } | null)?.code;
const isRuleRefusal = (e: unknown): e is LshError => codeOf(e) === 'forbidden' || codeOf(e) === 'invalid';

const initial = {
  map: null as GmMapState | null,
  view: 'gm' as MapView,
  player: null as PlayerView | null,
  detailId: null as number | null,
  detail: null as PlotDetail | null,
  op: null as OperationData | null,
  undo: [] as UndoEntry[],
  error: null as string | null,
  notice: null as string | null,
  loadError: null as string | null,
};

export const useGmMap = create<GmMapStore>((rawSet, get) => {
  const set = feedbackSet(rawSet);
  async function refreshOnce(gen: number): Promise<void> {
    const tasks: Promise<unknown>[] = [];
    const failed = (what: string, shown: boolean) => (e: unknown) => {
      if (gen !== generation || shown) return;
      set({ loadError: isRuleRefusal(e) ? e.message : `Could not load the ${what}.` });
    };
    if (watching.map) {
      tasks.push(api.gmMap().then((m) => { if (gen === generation) set({ map: m, loadError: null }); }, failed('map', get().map !== null)));
      if (get().view === 'player') {
        tasks.push(api.playerView().then((v) => { if (gen === generation) set({ player: v }); }, failed('player view', get().player !== null)));
      }
    }
    const id = get().detailId;
    if (id !== null) {
      tasks.push(api.plotDetail(id).then((d) => {
        if (gen === generation && get().detailId === id) set({ detail: d });
      }, (e) => {
        if (gen !== generation || get().detailId !== id) return;
        if (isRuleRefusal(e) && e.message === PLOT_GONE_TEXT) set({ detailId: null, detail: null, error: e.message }); // (the sheet closes)
        else if (isRuleRefusal(e)) set({ error: e.message });
      }));
    }
    if (watching.op) {
      tasks.push(api.operation().then((o) => { if (gen === generation) set({ op: o, loadError: null }); }, failed('operation', get().op !== null)));
    }
    await Promise.all(tasks);
  }

  /** A write: whatever fails keeps its text in `error` (unless the session was reset meanwhile) and rethrows; a
   *  refusal re-reads what is on screen (the plot / request may be gone). On success `applied` runs, a notice
   *  shows, then the screen is re-read. */
  async function fail(gen: number, e: unknown): Promise<void> {
    if (gen !== generation) return;
    set({ error: (e as { message?: string } | null)?.message || 'Could not reach the PC.' });
    if (isRuleRefusal(e)) { try { await get().refresh(); } catch { /* what is shown stays */ } }
  }

  async function write<T>(run: () => Promise<T>, applied?: (r: T) => void, notice?: string | ((r: T) => string | null)): Promise<T> {
    const gen = generation;
    let out: T;
    try {
      out = await run();
    } catch (e) {
      await fail(gen, e);
      throw e;
    }
    if (gen !== generation) return out;
    applied?.(out);
    const text = typeof notice === 'function' ? notice(out) : notice;
    if (text) set({ notice: text });
    await get().refresh();
    return out;
  }

  async function readOut<T>(run: () => Promise<T>): Promise<T> {
    const gen = generation;
    try { return await run(); } catch (e) { await fail(gen, e); throw e; }
  }

  function remember(plotId: number, what: string, snapshot: PlotSnapshot | null | undefined): void {
    if (!snapshot) return;
    const name = String(get().detail?.plot.id === plotId ? get().detail!.plot.name : snapshot.name ?? '');
    set({ undo: [{ plotId, name, what, snapshot }, ...get().undo].slice(0, UNDO_MAX) });
  }

  return {
    ...initial,

    refresh() {
      if (refreshing) { refreshAgain = true; return refreshing; }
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

    async loadMap() { watching.map = true; await get().refresh(); },
    watchMap(on) { watching.map = on; },
    async loadOperation() { watching.op = true; await get().refresh(); },
    watchOperation(on) { watching.op = on; },
    async setView(view) {
      if (get().view === view) return;
      set({ view, player: view === 'gm' ? null : get().player });
      await get().refresh();
    },
    async openPlot(id) {
      if (get().detailId === id) return;
      set({ detailId: id, detail: null });
      if (id !== null) await get().refresh();
    },
    clearError() { if (get().error !== null) set({ error: null }); },
    setNotice(text) { set({ notice: text }); },

    createPlot: (points) => write(() => api.createPlot(points).then((r) => r.id), undefined, 'Territory added.'),
    saveBoundary: (id, points) => write(() => api.saveBoundary(id, points), (r) => remember(id, 'boundary', r.snapshot), 'Boundary saved.').then(() => undefined),
    saveStyle: (id, values) => write(() => api.saveStyle(id, values), (r) => remember(id, 'name / colour', r.snapshot), 'Territory saved.').then(() => undefined),
    setOwner: (id, owner, announce) => write(() => api.setOwner(id, owner, announce), (r) => remember(id, 'owner', r.snapshot),
      (r) => (r.announced ? 'Owner set. The capture was posted to Discord.' : 'Owner set.')),
    // (the server's neighbour snapshot has nothing the undo could restore, and a deleted plot cannot come back: neither is kept)
    setNeighbours: (id, ids) => write<void>(() => api.setNeighbours(id, ids).then(() => undefined), undefined, 'Neighbours saved.'),
    deletePlot: (id) => write<void>(() => api.deletePlot(id).then(() => undefined), () => {
      set({ ...(get().detailId === id ? { detailId: null, detail: null } : {}), undo: get().undo.filter((u) => u.plotId !== id) });
    }, 'Territory deleted.'),
    runAction: (id, body) => write(() => api.plotAction(id, body), undefined, (r) => (r.announced ? 'Done. The capture was posted to Discord.' : 'Done.')),

    async undoLast() {
      const top = get().undo[0];
      if (!top) throw new LshError('invalid', 'Nothing to undo.');
      const pop = () => set({ undo: get().undo.filter((u) => u !== top) });
      try {
        await write(() => api.restore(top.plotId, top.snapshot), pop, `Undone: ${top.what} of ${top.name}.`);
      } catch (e) {
        // (a territory deleted since can never be restored: dropping it keeps the rest of the stack reachable)
        if (isRuleRefusal(e) && e.message === PLOT_GONE_TEXT) pop();
        throw e;
      }
    },

    addColor: (color, name) => write<void>(() => api.addColor(color, name).then(() => undefined), undefined, 'Colour added to the palette.'),
    removeColor: (id) => write<void>(() => api.removeColor(id).then(() => undefined), undefined, 'Colour removed from the palette.'),
    setMapImage: (imageB64) => write<void>(() => api.setMapImage(imageB64).then(() => undefined), () => { void useMap.getState().refresh(); }, 'Map image set.'),
    battleFromMission: (plotId) => readOut(() => api.battleFromMission(plotId)).then((r) => { set({ notice: r.message }); return r.session_id; }),

    startOperation: (values) => write(() => api.startOperation(values), undefined,
      (r) => (r.error ? `Operation started, but the Discord briefing failed: ${r.error}` : 'Operation started.')),
    closeOperation: () => write<void>(() => api.closeOperation(), undefined, 'Operation closed.'),
    answerRequest: (id, approve) => write<void>(() => api.answerRequest(id, approve), undefined, approve ? 'Request approved.' : 'Request rejected.'),

    async onEvent(frame) {
      let f: Frame;
      if (typeof frame === 'string') {
        try { f = JSON.parse(frame); } catch { return; }
      } else {
        f = frame;
      }
      if (!f || !EVENTS.includes(f.type)) return;
      if (!watching.map && !watching.op && get().detailId === null) return;
      await get().refresh();
    },

    reset() {
      generation += 1;
      refreshing = null;
      refreshAgain = false;
      watching = { map: false, op: false };
      set({ ...initial, undo: [] });
    },
  };
});
