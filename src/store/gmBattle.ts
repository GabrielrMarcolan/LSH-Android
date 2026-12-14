// The GM's battle: the sessions list and the open session's board, kept fresh by the `battle` live events. The PC
// decides everything (what each tap does, who may act, every refusal); this only mirrors it and sends the GM's taps.
// Lessons of 7b-1, kept here: write() surfaces EVERY failure in `error` (a refusal, a timeout, an unreachable PC);
// a refused write re-reads the board / list so what vanished on the PC goes back; screens never clear the shared
// error on unmount. A session that is gone while open sets `gone` and drops the board.
// Task 4 extends this store (pin panel, NPC attacks, requests, types): `write()` and `refreshBoard()` are the seams.
import { create } from 'zustand';
import * as api from '../api/gmBattle';
import type { Background, Brush, DoorForm, FogItem, GmBoard, SessionAction, SessionForm, SessionRow } from '../api/gmBattle';
import type { BattleState, TokenPicture } from '../api/battle';
import { LshError } from '../api/client';
import { RESET_CODE } from './resources';
import { knownTokens } from '../battle/format';

export { RESET_CODE };
export const SESSION_GONE_TEXT = 'That battle session is no longer available.';
export const PIN_GONE_TEXT = 'That pin is no longer on the map.';
type Frame = { id?: number; type: string; data?: any };
const EVENTS = ['battle', 'battle_turn', 'battle_react', 'battle_request', 'resync'];

export type BoardData = {
  state: BattleState | null;
  version: string;
  tokens: Record<string, TokenPicture>;
  terrainTypes: { id: number; name: string; color: string }[];
  conditionChoices: NonNullable<GmBoard['condition_choices']>;
  brushes: Brush[];
  doorForm: DoorForm | null;
  fogMenu: FogItem[];
  requests: any[];
  bulk: { enabled: boolean; accept_label: string; deny_label: string } | null;
};

type GmBattleStore = BoardData & {
  sessions: SessionRow[] | null;
  sessionForm: SessionForm | null;
  /** The open session (null: none). */
  sid: number | null;
  background: Background | null;
  /** The pin selected on the board (Task 4's panel shows it). */
  selectedPin: number | null;
  error: string | null;
  notice: string | null;
  loadError: string | null;
  /** The open session the PC no longer has: its screen goes back. */
  gone: number | null;
  loadSessions(): Promise<void>;
  /** The list screen is on screen (a `battle` event re-reads the list) or not. */
  watchList(on: boolean): void;
  openSession(sid: number): Promise<void>;
  closeSession(sid?: number): void;
  refresh(): Promise<void>;
  select(pinId: number | null): void;
  clearError(): void;
  setNotice(text: string | null): void;
  createSession(title: string, cols: number, rows: number): Promise<number>;
  saveSession(sid: number, values: { title?: string; cols?: number; rows?: number }): Promise<void>;
  deleteSession(sid: number): Promise<void>;
  runSession(sid: number, action: SessionAction): Promise<any>;
  paint(x: number, y: number, tile: string): Promise<{ skipped: number[][]; message: string | null }>;
  fogMenuAction(key: string): Promise<any>;
  fogCell(x: number, y: number, reveal: boolean): Promise<any>;
  placeDoor(x: number, y: number, size: number, vertical: boolean): Promise<any>;
  toggleDoor(x: number, y: number): Promise<any>;
  movePin(pid: number, x: number, y: number): Promise<any>;
  setBackground(imageB64: string, opacity?: number): Promise<void>;
  setOpacity(opacity: number): Promise<void>;
  removeBackground(): Promise<void>;
  onEvent(frame: Frame | string): Promise<void>;
  reset(): void;
};

let generation = 0;
let refreshing: Promise<void> | null = null;
let refreshAgain = false;
let watchingList = false;
/** The `background_version` the phone holds the picture of, for the open session (null: none read yet). */
let bgSeen: { sid: number; version: string } | null = null;

const codeOf = (e: unknown): string | undefined => (e as { code?: string } | null)?.code;
const isRuleRefusal = (e: unknown): e is LshError => codeOf(e) === 'forbidden' || codeOf(e) === 'invalid';

const emptyBoard: BoardData = {
  state: null, version: '', tokens: {}, terrainTypes: [], conditionChoices: [], brushes: [], doorForm: null, fogMenu: [], requests: [], bulk: null,
};
const initial = {
  ...emptyBoard,
  sessions: null as SessionRow[] | null,
  sessionForm: null as SessionForm | null,
  sid: null as number | null,
  background: null as Background | null,
  selectedPin: null as number | null,
  error: null as string | null,
  notice: null as string | null,
  loadError: null as string | null,
  gone: null as number | null,
};

export const useGmBattle = create<GmBattleStore>((set, get) => {
  /** The open session is gone: its board drops and the screen goes back with the PC's text. */
  function sessionGone(sid: number, text: string): void {
    if (get().sid !== sid) return;
    bgSeen = null;
    set({ ...emptyBoard, sid: null, background: null, selectedPin: null, gone: sid, error: text });
  }

  async function readBackground(gen: number, sid: number, version: string): Promise<void> {
    try {
      const bg = await api.background(sid);
      if (gen === generation && get().sid === sid) { bgSeen = { sid, version }; set({ background: bg }); }
    } catch { /* the picture stays as it was; the next change reads again */ }
  }

  function apply(gen: number, sid: number, r: GmBoard): void {
    if (gen !== generation || get().sid !== sid) return;
    if (r.unchanged || !r.state) { set({ loadError: null }); return; }
    const old = get();
    const tokens = { ...old.tokens };
    for (const [sheet, pic] of Object.entries(r.tokens ?? {})) if (pic && pic.image) tokens[sheet] = pic;
    const ids = new Set((r.state.pins ?? []).map((p: any) => Number(p.id)));
    set({
      state: r.state, version: r.version ?? '', tokens,
      terrainTypes: r.terrain_types ?? old.terrainTypes,
      conditionChoices: r.condition_choices ?? old.conditionChoices,
      brushes: r.brushes ?? old.brushes,
      doorForm: r.door_form ?? old.doorForm,
      fogMenu: r.fog_menu ?? old.fogMenu,
      requests: r.requests ?? r.state.requests ?? old.requests,
      bulk: r.bulk ?? old.bulk,
      selectedPin: old.selectedPin !== null && ids.has(old.selectedPin) ? old.selectedPin : null,
      loadError: null,
    });
    const bv = String((r.state.session as any)?.background_version ?? '0');
    if (!bgSeen || bgSeen.sid !== sid || bgSeen.version !== bv) void readBackground(gen, sid, bv);
  }

  async function refreshOnce(gen: number): Promise<void> {
    const sid = get().sid;
    const tasks: Promise<unknown>[] = [];
    if (watchingList) {
      tasks.push(api.sessions().then((r) => {
        if (gen === generation) set({ sessions: r.sessions, sessionForm: r.form, ...(get().sessions === null ? { loadError: null } : {}) });
      }, (e) => {
        if (gen === generation && get().sessions === null) set({ loadError: isRuleRefusal(e) ? e.message : 'Could not load the battle sessions.' });
      }));
    }
    if (sid !== null) {
      const cur = get();
      tasks.push(api.board(sid, cur.state ? cur.version : '', knownTokens(cur.tokens)).then((r) => apply(gen, sid, r), (e) => {
        if (gen !== generation || get().sid !== sid) return;
        if (isRuleRefusal(e)) {
          if (e.message === SESSION_GONE_TEXT) sessionGone(sid, e.message);
          else if (get().state === null) set({ loadError: e.message });
          else set({ error: e.message });
        } else if (get().state === null) set({ loadError: 'Could not load the battle.' });
      }));
    }
    await Promise.all(tasks);
  }

  /** A write: whatever fails keeps its text in `error` (unless the session was reset meanwhile) and rethrows; a
   *  refusal re-reads the board and list (the pin / session may be gone), a gone open session closes the screen.
   *  On success `applied` runs, then the board is re-read. */
  async function write<T>(run: () => Promise<T>, applied?: (r: T) => void, notice?: string | ((r: T) => string | null)): Promise<T> {
    const gen = generation;
    let out: T;
    try {
      out = await run();
    } catch (e) {
      if (gen === generation) {
        const text = (e as { message?: string } | null)?.message || 'Could not reach the PC.';
        set({ error: text });
        if (isRuleRefusal(e)) {
          const sid = get().sid;
          if (sid !== null && text === SESSION_GONE_TEXT) sessionGone(sid, text);
          else { try { await get().refresh(); } catch { /* what is shown stays */ } }
        }
      }
      throw e;
    }
    if (gen !== generation) return out;
    applied?.(out);
    const text = typeof notice === 'function' ? notice(out) : notice;
    if (text) set({ notice: text });
    await get().refresh();
    return out;
  }

  return {
    ...initial,

    async loadSessions() { await get().refresh(); },
    watchList(on) { watchingList = on; },

    async openSession(sid) {
      bgSeen = null;
      set({ ...emptyBoard, sid, background: null, selectedPin: null, gone: null, loadError: null });
      await get().refresh();
    },
    closeSession(sid) {
      if (sid === undefined || get().sid === sid) { bgSeen = null; set({ ...emptyBoard, sid: null, background: null, selectedPin: null }); }
    },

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

    select(pinId) { set({ selectedPin: pinId }); },
    clearError() { if (get().error !== null) set({ error: null }); },
    setNotice(text) { set({ notice: text }); },

    createSession: (title, cols, rows) => write(() => api.createSession(title, cols, rows), undefined, 'Battle session created.'),
    saveSession: (sid, values) => write<void>(() => api.updateSession(sid, values), undefined, 'Battle session saved.'),
    deleteSession: (sid) => write<void>(() => api.deleteSession(sid), () => get().closeSession(sid), 'Battle session deleted.'),
    runSession: (sid, action) => write(() => api.sessionAction(sid, action), undefined, ACTION_NOTICE[action]),

    paint: (x, y, tile) => write(() => api.paint(need(get().sid), [[x, y]], tile), undefined, (r) => r?.message || null),
    fogMenuAction: (key) => write(() => api.fogKey(need(get().sid), key)),
    fogCell: (x, y, reveal) => write(() => api.fogCells(need(get().sid), [[x, y]], reveal)),
    placeDoor: (x, y, size, vertical) => write(() => api.placeDoor(need(get().sid), x, y, size, vertical)),
    toggleDoor: (x, y) => write(() => api.toggleDoor(need(get().sid), x, y)),
    movePin: (pid, x, y) => write(() => api.movePin(pid, x, y)),
    setBackground: (imageB64, opacity) => write<void>(() => api.setBackground(need(get().sid), imageB64, opacity), undefined, imageB64 ? 'Background set.' : 'Background removed.'),
    setOpacity: (opacity) => write<void>(() => api.setOpacity(need(get().sid), opacity)),
    removeBackground: () => get().setBackground(''),

    async onEvent(frame) {
      let f: Frame;
      if (typeof frame === 'string') {
        try { f = JSON.parse(frame); } catch { return; }
      } else {
        f = frame;
      }
      if (!f || !EVENTS.includes(f.type)) return;
      const sid = get().sid;
      if (f.type === 'battle' && f.data?.session_id !== undefined && sid !== null && Number(f.data.session_id) !== sid && !watchingList) return;
      if (sid === null && !watchingList) return;
      await get().refresh();
    },

    reset() {
      generation += 1;
      refreshing = null;
      refreshAgain = false;
      watchingList = false;
      bgSeen = null;
      set({ ...initial });
    },
  };
});

const ACTION_NOTICE: Record<SessionAction, string> = {
  start: 'Battle started.', next: 'Next turn.', 'roll-missing': 'Initiative rolled for the missing players.', end: 'Battle ended.',
};

function need(sid: number | null): number {
  if (sid === null) throw new LshError('invalid', SESSION_GONE_TEXT);
  return sid;
}
