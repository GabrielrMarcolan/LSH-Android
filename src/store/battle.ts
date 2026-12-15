// The player's tactical battle, kept fresh by the `battle` / `battle_turn` / `battle_react` live events. The
// server decides everything (what this player sees, who may act, the move reach, the attack preview); this
// only mirrors it. A refusal (400/403) keeps the screen as it was and only sets `error`. `unchanged` answers keep
// the last known state AND pending reactions; only a full answer replaces them. A battle that ends, or my pin
// leaving it, drops the screen to the "no battle" state with a message.
import { feedbackSet } from '../ui/feedback';
import { create } from 'zustand';
import * as api from '../api/battle';
import type { BattleAnswer, BattleState, Preview, Reach, TokenPicture } from '../api/battle';
import { LshError } from '../api/client';
import { RESET_CODE } from './resources';
import { NO_BATTLE_TEXT, PIN_GONE_TEXT, knownTokens, ownPin } from '../battle/format';

export { RESET_CODE };
type Frame = { id?: number; type: string; data?: any };
export type Mode = 'idle' | 'move' | 'aim';
const EVENTS = ['battle', 'battle_turn', 'battle_react', 'resync'];

type BattleStore = {
  battle: { id: number; title: string } | null;
  state: BattleState | null;
  version: string;
  reactions: any[];
  requests: any[];
  tokens: Record<string, TokenPicture>;
  terrainTypes: { id: number; name: string; color: string }[];
  /** The battle's background picture (read again when the session's `background_version` changes). */
  background: { image_b64: string; opacity: number } | null;
  /** Why the screen is in the "no battle" state (the server's text); null while a battle shows. */
  message: string | null;
  /** The battle id my pin left (the screen stays in "no battle" for it until my pin is back). */
  droppedFor: number | null;
  pinSeenFor: number | null;
  mode: Mode;
  aimKey: string | null;
  aimCell: [number, number] | null;
  reach: Reach | null;
  preview: Preview | null;
  error: string | null;
  loadError: string | null;
  loadBattle(): Promise<void>;
  /** The screen lost focus: a battle event no longer re-reads. What is loaded stays. */
  release(): void;
  refresh(): Promise<void>;
  clearError(): void;
  startMove(): Promise<void>;
  startAim(key: string): Promise<void>;
  aimAt(x: number, y: number): Promise<void>;
  cancel(): void;
  moveTo(x: number, y: number): Promise<any>;
  confirmAttack(): Promise<any>;
  dash(): Promise<any>;
  react(requestId: number, reaction: string, counterKey?: string | null, perks?: string[]): Promise<any>;
  initiative(): Promise<any>;
  save(condition: string): Promise<any>;
  roll(key: string): Promise<any>;
  perks(): Promise<api.PerkOption[]>;
  requestPerk(key: string, note: string, extra?: { target?: number | null; choice?: string | null; amount?: number | null }): Promise<any>;
  setAura(on: boolean): Promise<any>;
  reforco(): Promise<any>;
  onEvent(frame: Frame | string): Promise<void>;
  reset(): void;
};

let generation = 0;
let refreshing: Promise<void> | null = null;
let refreshAgain = false;
let queue: Promise<unknown> = Promise.resolve();
let queued = 0;
let overlaySeq = 0;
let wanted = false;
/** The battle id and `background_version` whose picture the phone holds. */
let bgSeen = '';

const codeOf = (e: unknown): string | undefined => (e as { code?: string } | null)?.code;
const isRuleRefusal = (e: unknown): e is LshError => codeOf(e) === 'forbidden' || codeOf(e) === 'invalid';

const initial = {
  battle: null as { id: number; title: string } | null,
  state: null as BattleState | null,
  version: '',
  reactions: [] as any[],
  requests: [] as any[],
  tokens: {} as Record<string, TokenPicture>,
  terrainTypes: [] as { id: number; name: string; color: string }[],
  background: null as { image_b64: string; opacity: number } | null,
  message: null as string | null,
  droppedFor: null as number | null,
  pinSeenFor: null as number | null,
  mode: 'idle' as Mode,
  aimKey: null as string | null,
  aimCell: null as [number, number] | null,
  reach: null as Reach | null,
  preview: null as Preview | null,
  error: null as string | null,
  loadError: null as string | null,
};
const noOverlay = { mode: 'idle' as Mode, aimKey: null, aimCell: null, reach: null, preview: null };

export const useBattle = create<BattleStore>((rawSet, get) => {
  const set = feedbackSet(rawSet);
  /** The screen goes to the "no battle" state with the server's text. */
  function toNone(message: string | null): void {
    overlaySeq += 1;
    bgSeen = '';
    set({ battle: null, state: null, version: '', reactions: [], requests: [], background: null, message, ...noOverlay });
  }

  function myPinId(): number | null {
    const own = ownPin(get().state);
    return own ? Number(own.id) : null;
  }

  function overlayFailed(gen: number, seq: number, e: unknown): void {
    if (gen !== generation || seq !== overlaySeq) return;
    if (isRuleRefusal(e)) set({ error: e.message, ...noOverlay });
    else set({ error: (e as Error)?.message || 'Could not load that.', ...noOverlay });
  }

  /** Re-reads the reach / preview the server gives for the mode on screen (after the state changed). */
  async function refetchOverlay(gen: number): Promise<void> {
    const { mode, aimKey, aimCell } = get();
    const pin = myPinId();
    if (mode === 'idle') return;
    if (pin === null) { set({ ...noOverlay }); return; }
    const seq = ++overlaySeq;
    try {
      if (mode === 'move') {
        const r = await api.reach(pin);
        if (gen === generation && seq === overlaySeq && get().mode === 'move') set({ reach: r });
      } else if (aimKey) {
        const p = await api.preview(pin, aimKey, aimCell);
        if (gen === generation && seq === overlaySeq && get().mode === 'aim') set({ preview: p });
      }
    } catch (e) {
      overlayFailed(gen, seq, e);
    }
  }

  function apply(gen: number, r: BattleAnswer): void {
    if (gen !== generation) return;
    if (!r.battle) {
      if (get().battle !== null || get().state) toNone(NO_BATTLE_TEXT); // it ended (or I was taken out of it)
      set({ loadError: null });
      return;
    }
    if (r.unchanged) { // nothing else changed: the state and the pending reactions stay as they were
      set({ battle: r.battle, loadError: null });
      return;
    }
    if (!r.state) return;
    const id = r.battle.id;
    const old = get();
    const tokens = { ...(old.battle?.id === id ? old.tokens : {}) };
    for (const [sheet, pic] of Object.entries(r.tokens ?? {})) if (pic && pic.image) tokens[sheet] = pic;
    const own = ownPin(r.state);
    const sameBattle = old.battle?.id === id;
    let droppedFor = sameBattle || old.droppedFor === id ? old.droppedFor : null;
    let pinSeenFor = sameBattle ? old.pinSeenFor : null;
    let message: string | null = null;
    if (own) { droppedFor = null; pinSeenFor = id; }
    else if (pinSeenFor === id && droppedFor !== id) { droppedFor = id; message = PIN_GONE_TEXT; }
    set({
      battle: r.battle, state: r.state, version: r.version ?? '',
      reactions: r.pending?.reactions ?? r.state.reactions ?? [], requests: r.pending?.requests ?? r.state.requests ?? [],
      tokens, terrainTypes: r.terrain_types ?? old.terrainTypes,
      background: sameBattle ? old.background : null,
      droppedFor, pinSeenFor, loadError: null,
      message: droppedFor === id ? (message ?? old.message ?? PIN_GONE_TEXT) : null,
      ...(droppedFor === id ? noOverlay : {}),
    });
    if (droppedFor !== id) void refetchOverlay(gen);
    const bgKey = `${id}:${(r.state.session as any).background_version ?? 0}`;
    if (bgKey !== bgSeen) void readBackground(gen, id, bgKey);
  }

  async function readBackground(gen: number, id: number, key: string): Promise<void> {
    try {
      const bg = await api.background();
      if (gen === generation && get().battle?.id === id) { bgSeen = key; set({ background: bg }); }
    } catch { /* the picture stays as it was; the next change reads again */ }
  }

  function enqueue<T>(run: () => Promise<T>): Promise<T> {
    const gen = generation;
    queued += 1;
    const task = async (): Promise<T> => {
      try {
        if (gen !== generation) throw new LshError(RESET_CODE, 'Signed out.');
        return await run();
      } catch (e) {
        if (gen === generation && isRuleRefusal(e)) {
          if (e.message === NO_BATTLE_TEXT) toNone(e.message); // the battle is over for me: the server says so
          else set({ error: e.message });
        }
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

  async function refreshOnce(gen: number): Promise<void> {
    const cur = get();
    const shown = cur.state ? cur.version : '';
    try {
      const r = await api.battle(shown, knownTokens(cur.tokens));
      apply(gen, r);
    } catch (e) {
      if (gen !== generation) return;
      if (get().state !== null) return; // keep showing what is loaded; the next event reads again
      set({ loadError: isRuleRefusal(e) ? e.message : 'Could not load the battle.' });
    }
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

    async loadBattle() { wanted = true; await get().refresh(); },
    release() { wanted = false; },
    clearError() { if (get().error !== null) set({ error: null }); },

    async startMove() {
      const pin = myPinId();
      if (pin === null) return;
      const gen = generation;
      const seq = ++overlaySeq;
      set({ mode: 'move', aimKey: null, aimCell: null, preview: null, reach: null });
      try {
        const r = await api.reach(pin);
        if (gen === generation && seq === overlaySeq) set({ reach: r });
      } catch (e) { overlayFailed(gen, seq, e); }
    },

    async startAim(key) {
      const pin = myPinId();
      if (pin === null) return;
      const gen = generation;
      const seq = ++overlaySeq;
      set({ mode: 'aim', aimKey: key, aimCell: null, reach: null, preview: null });
      try {
        const p = await api.preview(pin, key, null);
        if (gen === generation && seq === overlaySeq) set({ preview: p });
      } catch (e) { overlayFailed(gen, seq, e); }
    },

    async aimAt(x, y) {
      const pin = myPinId();
      const key = get().aimKey;
      if (pin === null || !key) return;
      const gen = generation;
      const seq = ++overlaySeq;
      set({ aimCell: [x, y] });
      try {
        const p = await api.preview(pin, key, [x, y]);
        if (gen === generation && seq === overlaySeq) set({ preview: p });
      } catch (e) { overlayFailed(gen, seq, e); }
    },

    cancel() { overlaySeq += 1; set({ ...noOverlay }); },

    moveTo: (x, y) => enqueue(async () => {
      const pin = myPinId();
      if (pin === null) throw new LshError('invalid', 'Your pin is not on the board.');
      const r = await api.move(pin, x, y);
      overlaySeq += 1;
      set({ ...noOverlay });
      return r;
    }),

    confirmAttack: () => enqueue(async () => {
      const { aimKey, aimCell, preview } = get();
      const pin = myPinId();
      if (pin === null || !aimKey) throw new LshError('invalid', 'Pick an attack first.');
      // only the preview of the cell aimed at now (a quick second tap leaves the old one on screen)
      const aim = preview?.aim;
      if (!aimCell || !aim || aim[0] !== aimCell[0] || aim[1] !== aimCell[1]) throw new LshError('invalid', 'Wait for the aim to load.');
      const r = await api.attack(pin, aimKey, aim as [number, number], preview?.target ?? null);
      overlaySeq += 1;
      set({ ...noOverlay });
      return r;
    }),

    dash: () => enqueue(async () => api.dash(need(myPinId()))),
    react: (requestId, reaction, counterKey, perks) => enqueue(() => api.react(requestId, reaction, counterKey, perks ?? [])),
    initiative: () => enqueue(async () => api.initiative(need(myPinId()))),
    save: (condition) => enqueue(async () => api.save(need(myPinId()), condition)),
    roll: (key) => enqueue(async () => api.roll(need(myPinId()), key)),
    async perks() { return api.perks(need(myPinId())); },
    requestPerk: (key, note, extra) => enqueue(async () => api.requestPerk(need(myPinId()), key, note, extra)),
    setAura: (on) => enqueue(async () => api.aura(need(myPinId()), on)),
    reforco: () => enqueue(async () => api.reforco(need(myPinId()))),

    async onEvent(frame) {
      let f: Frame;
      if (typeof frame === 'string') {
        try { f = JSON.parse(frame); } catch { return; }
      } else {
        f = frame;
      }
      if (f && EVENTS.includes(f.type) && wanted) await get().refresh();
    },

    reset() {
      generation += 1;
      overlaySeq += 1;
      refreshing = null;
      refreshAgain = false;
      queue = Promise.resolve();
      queued = 0;
      wanted = false;
      bgSeen = '';
      set({ ...initial });
    },
  };
});

function need(pin: number | null): number {
  if (pin === null) throw new LshError('invalid', 'Your pin is not on the board.');
  return pin;
}
