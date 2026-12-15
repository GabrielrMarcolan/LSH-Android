// The GM's battle: the sessions list and the open session's board, kept fresh by the `battle` live events. The PC
// decides everything (what each tap does, who may act, every refusal); this only mirrors it and sends the GM's taps.
// Lessons of 7b-1, kept here: write() surfaces EVERY failure in `error` (a refusal, a timeout, an unreachable PC);
// a refused write re-reads the board / list so what vanished on the PC goes back; screens never clear the shared
// error on unmount. A session that is gone while open sets `gone` and drops the board.
// It also carries the pin tools: the selected pin's NPC attacks, the aim of an attack, the requests and the types.
import { feedbackSet } from '../ui/feedback';
import { create } from 'zustand';
import * as api from '../api/gmBattle';
import type {
  AddPinValues, AttackEntry, AttackList, Background, Brush, ConditionAdd, ConditionTypes, DoorForm, FogItem, GmBoard, MenuItem, PinEdit, PinForm,
  RequestRow, ResolveBody, SessionAction, SessionForm, SessionRow, TerrainForm, TerrainType,
} from '../api/gmBattle';
import type { BattleState, TokenPicture } from '../api/battle';
import { LshError } from '../api/client';
import { RESET_CODE } from './resources';
import { knownTokens, rollText } from '../battle/format';
import { bulkNotice } from '../battle/gm';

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
  requests: RequestRow[];
  bulk: { enabled: boolean; accept_label: string; deny_label: string } | null;
};

export type Aim = { pin: number; key: string; label: string; index: number | null; name: string | null };

type GmBattleStore = BoardData & {
  pinForm: PinForm | null;
  /** The saved NPC attacks of a pin (read when its panel opens). */
  attacks: (AttackList & { pid: number }) | null;
  /** The attack being aimed: the preview of the cell tapped (the server says what it hits). */
  aim: Aim | null;
  aimCell: [number, number] | null;
  preview: any | null;
  terrainList: { types: TerrainType[]; form: TerrainForm } | null;
  conditionList: ConditionTypes | null;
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
  loadPinForm(): Promise<PinForm>;
  addPins(values: AddPinValues): Promise<number[]>;
  pinMenu(pid: number, selected?: number | null): Promise<MenuItem[]>;
  pinAction(pid: number, key: string, args: Record<string, any>): Promise<any>;
  editPin(pid: number, sent: PinEdit): Promise<any>;
  deletePin(pid: number): Promise<void>;
  adjustHp(pid: number, delta: number): Promise<any>;
  adjustVitals(pid: number, vida: number, fv: number): Promise<any>;
  addCondition(pid: number, body: ConditionAdd): Promise<any>;
  removeCondition(pid: number, name: string): Promise<any>;
  rollSave(pid: number, condition: string): Promise<any>;
  rollPin(pid: number, key: string): Promise<any>;
  loadAttacks(pid: number): Promise<void>;
  addAttack(pid: number, entry: AttackEntry): Promise<any>;
  editAttack(pid: number, index: number, entry: AttackEntry, expectedName: string, copy: boolean): Promise<any>;
  deleteAttack(pid: number, index: number, name: string): Promise<void>;
  startAim(aim: Aim): Promise<void>;
  aimAt(x: number, y: number): Promise<void>;
  cancelAim(): void;
  fireAim(): Promise<any>;
  resolveRequest(rid: number, body: ResolveBody, notice?: string): Promise<any>;
  resolveAll(ids: number[], accept: boolean, amounts: Record<string, number | null>): Promise<{ done: number[]; skipped: number[] }>;
  loadTerrainTypes(): Promise<void>;
  saveTerrain(id: number | null, values: { name?: string; color?: string }): Promise<number>;
  deleteTerrain(id: number): Promise<void>;
  loadConditionTypes(): Promise<void>;
  saveConditionType(id: number | null, body: { name?: string; values?: Record<string, any> }): Promise<number>;
  deleteConditionType(id: number): Promise<void>;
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
  pinForm: null as PinForm | null,
  attacks: null as GmBattleStore['attacks'],
  aim: null as Aim | null,
  aimCell: null as [number, number] | null,
  preview: null as any,
  terrainList: null as GmBattleStore['terrainList'],
  conditionList: null as ConditionTypes | null,
  error: null as string | null,
  notice: null as string | null,
  loadError: null as string | null,
  gone: null as number | null,
};

export const useGmBattle = create<GmBattleStore>((rawSet, get) => {
  const set = feedbackSet(rawSet);
  /** The open session is gone: its board drops and the screen goes back with the PC's text. */
  function sessionGone(sid: number, text: string): void {
    if (get().sid !== sid) return;
    bgSeen = null;
    set({ ...emptyBoard, sid: null, background: null, selectedPin: null, attacks: null, ...noAim, gone: sid, error: text });
  }

  /** One picture read at a time per session: a trigger while one runs is queued (at most one, the newest
   *  version) and runs after it when that version is not the one just read. */
  const bgReading = new Map<number, Promise<void>>();
  const bgQueued = new Map<number, string>();
  function readBackground(gen: number, sid: number, version: string): Promise<void> {
    const running = bgReading.get(sid);
    if (running) {
      bgQueued.set(sid, version);
      return running;
    }
    const read: Promise<void> = (async () => {
      try {
        const bg = await api.background(sid);
        if (gen === generation && get().sid === sid) { bgSeen = { sid, version }; set({ background: bg }); }
      } catch (e) {
        // the picture stays as it was; the next change reads again
        if (gen === generation && get().sid === sid && !get().error) {
          set({ error: (e as { message?: string } | null)?.message || 'Could not load the background.' });
        }
      } finally {
        bgReading.delete(sid);
        const next = bgQueued.get(sid);
        bgQueued.delete(sid);
        if (next !== undefined && gen === generation && get().sid === sid && !(bgSeen && bgSeen.sid === sid && bgSeen.version === next)) {
          void readBackground(gen, sid, next);
        }
      }
    })();
    bgReading.set(sid, read);
    return read;
  }

  function apply(gen: number, sid: number, r: GmBoard): void {
    if (gen !== generation || get().sid !== sid) return;
    if (r.unchanged || !r.state) { set({ loadError: null }); return; }
    const old = get();
    const tokens = { ...old.tokens };
    for (const [sheet, pic] of Object.entries(r.tokens ?? {})) if (pic && pic.image) tokens[sheet] = pic;
    const ids = new Set((r.state.pins ?? []).map((p: any) => Number(p.id)));
    const aimGone = old.aim !== null && !ids.has(old.aim.pin);
    set({
      ...(aimGone ? { aim: null, aimCell: null, preview: null } : {}),
      ...(old.attacks && !ids.has(old.attacks.pid) ? { attacks: null } : {}),
      state: r.state, version: r.version ?? '', tokens,
      terrainTypes: r.terrain_types ?? old.terrainTypes,
      conditionChoices: r.condition_choices ?? old.conditionChoices,
      brushes: r.brushes ?? old.brushes,
      doorForm: r.door_form ?? old.doorForm,
      fogMenu: r.fog_menu ?? old.fogMenu,
      requests: r.requests ?? r.state.requests ?? old.requests,
      bulk: r.bulk ?? old.bulk,
      sessionForm: r.session_form ?? old.sessionForm,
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
        } else set({ loadError: get().state === null ? 'Could not load the battle.' : 'Could not refresh the battle.' });
      }));
    }
    await Promise.all(tasks);
  }

  /** A write: whatever fails keeps its text in `error` (unless the session was reset meanwhile) and rethrows; a
   *  refusal re-reads the board and list (the pin / session may be gone), a gone open session closes the screen.
   *  On success `applied` runs, then the board is re-read. */
  async function fail(gen: number, e: unknown): Promise<void> {
    if (gen !== generation) return;
    const text = (e as { message?: string } | null)?.message || 'Could not reach the PC.';
    set({ error: text });
    if (isRuleRefusal(e)) {
      const sid = get().sid;
      if (sid !== null && text === SESSION_GONE_TEXT) sessionGone(sid, text);
      else { try { await get().refresh(); } catch { /* what is shown stays */ } }
    }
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

  /** A read the GM asked for (a form, a menu, the attacks): a failure surfaces like a write's. */
  async function readOut<T>(run: () => Promise<T>): Promise<T> {
    const gen = generation;
    try { return await run(); } catch (e) { await fail(gen, e); throw e; }
  }

  /** An attack write: afterwards (done or refused) the attack list is read again, so an attack changed on the PC shows. */
  async function attackWrite<T>(pid: number, run: () => Promise<T>, notice: string): Promise<T> {
    try { return await write(run, undefined, notice); } finally { try { await get().loadAttacks(pid); } catch { /* the error is in the toast */ } }
  }
  let aimSeq = 0;
  const noAim = { aim: null as Aim | null, aimCell: null as [number, number] | null, preview: null as any };

  return {
    ...initial,

    async loadSessions() { await get().refresh(); },
    watchList(on) { watchingList = on; },

    async openSession(sid) {
      bgSeen = null;
      set({ ...emptyBoard, sid, background: null, selectedPin: null, attacks: null, ...noAim, gone: null, loadError: null });
      await get().refresh();
    },
    closeSession(sid) {
      if (sid === undefined || get().sid === sid) { bgSeen = null; set({ ...emptyBoard, sid: null, background: null, selectedPin: null, attacks: null, ...noAim }); }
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

    select(pinId) { set({ selectedPin: pinId, ...(get().aim && get().aim!.pin !== pinId ? noAim : {}) }); },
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
    async loadPinForm() {
      const form = await readOut(() => api.pinForm(need(get().sid)));
      set({ pinForm: form });
      return form;
    },
    addPins: (values) => write(() => api.addPins(need(get().sid), values), (ids) => { if (ids.length) set({ selectedPin: ids[0] }); }, (ids) => (ids.length > 1 ? `${ids.length} pins added.` : 'Pin added.')),
    pinMenu: (pid, selected) => readOut(() => api.pinMenu(pid, undefined, selected)),
    pinAction: (pid, key, args) => write(() => api.pinAction(pid, key, args)),
    editPin: (pid, sent) => write(() => api.editPin(pid, sent), undefined, 'Pin saved.'),
    deletePin: (pid) => write<void>(() => api.deletePin(pid), () => {
      set({ ...(get().selectedPin === pid ? { selectedPin: null } : {}), ...(get().aim?.pin === pid ? noAim : {}) });
    }, 'Pin removed.'),
    adjustHp: (pid, delta) => write(() => api.adjustHp(pid, delta)),
    adjustVitals: (pid, vida, fv) => write(() => api.adjustVitals(pid, vida, fv)),
    addCondition: (pid, body) => write(() => api.addCondition(pid, body), undefined, 'Condition added.'),
    removeCondition: (pid, name) => write(() => api.removeCondition(pid, name), undefined, 'Condition removed.'),
    rollSave: (pid, condition) => write(() => api.rollSave(pid, condition), undefined, (r) => r?.message ?? null),
    rollPin: (pid, key) => write(() => api.pinRoll(pid, key), undefined, (r) => rollText(r)),

    async loadAttacks(pid) {
      const list = await readOut(() => api.attacks(pid));
      set({ attacks: { ...list, pid } });
    },
    addAttack: (pid, entry) => attackWrite(pid, () => api.addAttack(pid, entry), 'Attack added.'),
    editAttack: (pid, index, entry, expectedName, copy) =>
      attackWrite(pid, () => api.editAttack(pid, index, entry, expectedName, copy), copy ? 'Attack duplicated.' : 'Attack saved.'),
    deleteAttack: (pid, index, name) => attackWrite<void>(pid, () => api.deleteAttack(pid, index, name), 'Attack deleted.'),

    async startAim(aim) {
      const gen = generation;
      const seq = ++aimSeq;
      set({ aim, aimCell: null, preview: null });
      try {
        const p = await api.preview(need(get().sid), aim.pin, aim.key, null);
        if (gen === generation && seq === aimSeq) set({ preview: p });
      } catch (e) { if (seq === aimSeq) { set({ ...noAim }); await fail(gen, e); } }
    },
    async aimAt(x, y) {
      const aim = get().aim;
      if (!aim) return;
      const gen = generation;
      const seq = ++aimSeq;
      set({ aimCell: [x, y] });
      try {
        const p = await api.preview(need(get().sid), aim.pin, aim.key, [x, y]);
        if (gen === generation && seq === aimSeq) set({ preview: p });
      } catch (e) { if (seq === aimSeq) await fail(gen, e); }
    },
    cancelAim() { aimSeq += 1; set({ ...noAim }); },
    async fireAim() {
      const { aim, aimCell, preview } = get();
      if (!aim) throw new LshError('invalid', 'Pick an attack first.');
      const at = preview?.aim;
      if (!aimCell || !at || at[0] !== aimCell[0] || at[1] !== aimCell[1]) throw new LshError('invalid', 'Wait for the aim to load.');
      const target: number | null = preview?.target ?? null;
      const spot: [number, number] = [at[0], at[1]];
      const clear = () => { aimSeq += 1; set({ ...noAim }); };
      try {
        if (aim.index !== null) {
          return await attackWrite(aim.pin, () => api.fireAttack(aim.pin, aim.index as number, aim.name ?? '', spot, target), '').then((r) => { clear(); set({ notice: r.message }); return r; });
        }
        return await write(() => api.pinAttack(aim.pin, aim.key, spot, target), clear, (r) => rollText(r));
      } catch (e) {
        clear();     // (the attack may have changed under the index: aim again)
        throw e;
      }
    },

    resolveRequest: (rid, body, notice) => write(() => api.resolveRequest(rid, body), undefined, notice ?? (body.accept ? 'Accepted.' : 'Denied.')),
    resolveAll: (ids, accept, amounts) => write(() => api.resolveAll(ids, accept, amounts), undefined, (r) => bulkNotice(r.done.length, r.skipped.length)),

    async loadTerrainTypes() { set({ terrainList: await readOut(() => api.terrainTypes()) }); },
    async saveTerrain(id, values) {
      try { return await write(() => api.saveTerrain(id, values), undefined, 'Terrain saved.'); } finally { try { await get().loadTerrainTypes(); } catch { /* in the toast */ } }
    },
    async deleteTerrain(id) {
      try { await write<void>(() => api.deleteTerrain(id), undefined, 'Terrain deleted.'); } finally { try { await get().loadTerrainTypes(); } catch { /* in the toast */ } }
    },
    async loadConditionTypes() { set({ conditionList: await readOut(() => api.conditionTypes()) }); },
    async saveConditionType(id, body) {
      try { return await write(() => api.saveConditionType(id, body), undefined, 'Condition saved.'); } finally { try { await get().loadConditionTypes(); } catch { /* in the toast */ } }
    },
    async deleteConditionType(id) {
      try { await write<void>(() => api.deleteConditionType(id), undefined, 'Condition deleted.'); } finally { try { await get().loadConditionTypes(); } catch { /* in the toast */ } }
    },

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
