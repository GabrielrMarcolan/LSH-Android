// Sheet (ficha) state, kept fresh by the live events of the phone service. The server decides
// everything (VIDA/FV maximums, limits, who may edit); this only mirrors what it says. A 403 on the
// open sheet closes it and shows the server's text; a 400 keeps it open and only shows the text.
import { feedbackSet } from '../ui/feedback';
import { create } from 'zustand';
import * as api from '../api/sheets';
import type { Explain, NewSheet, Roll, Sheet, SheetRequest, SheetResult, UpdateChanges } from '../api/sheets';
import type { LshError } from '../api/client';

type Frame = { id?: number; type: string; data?: any };
export type OpenSheet = { sheet: Sheet; explain: Explain; myRequest: SheetRequest | null };

type SheetsState = {
  list: Sheet[];
  version: number | string | null;
  attributeLimit: number;
  discordLinked: boolean;
  requestsWaiting: number;
  /** Goes up on every sheets / sheet_request / resync event: the requests screen re-reads when it changes. */
  requestsVersion: number;
  openId: number | null;
  /** The open sheet (the brief's `open` data; named `opened` because `open` is the action). */
  opened: OpenSheet | null;
  lastRoll: Roll | null;
  /** The open sheet changed (on Discord / the PC / another phone) while the edit form had unsaved edits. */
  changedElsewhere: boolean;
  error: string | null;
  /** The sheet the server refused (403) while it was open: its screen goes back. Not set by close(). */
  revoked: number | null;
  refresh(): Promise<void>;
  open(id: number): Promise<void>;
  /** `id`: close only if that sheet is the open one (a replaced screen closes late). */
  close(id?: number): void;
  /** The edit screen says whether its form holds unsaved edits (so a remote change is not discarded). */
  setEditing(dirty: boolean): void;
  /** The screen forgets the last refusal when a new action starts. */
  clearError(): void;
  /** Every tap is sent, in order; the server's new current VIDA/FV are applied. */
  adjust(id: number, dv: number, dfv: number): Promise<void>;
  roll(id: number, key: string): Promise<Roll>;
  save(id: number, changes: UpdateChanges): Promise<SheetResult>;
  create(values: NewSheet): Promise<SheetResult>;
  remove(id: number): Promise<SheetResult | null>;
  principal(id: number): Promise<void>;
  setToken(id: number, b64: string): Promise<void>;
  cancelRequest(rid: number): Promise<void>;
  decide(rid: number, accept: boolean, note: string): Promise<void>;
  onEvent(frame: Frame | string): Promise<void>;
  reset(): void;
};

// Module state that is not UI: a generation (a reset makes late answers harmless), the in-flight
// refresh guards, the serial queue of adjusts and the edit form's dirty flag.
let generation = 0;
let refreshing: Promise<void> | null = null;
let refreshAgain = false;
let adjustQueue: Promise<unknown> = Promise.resolve();
let editing = false;

function codeOf(e: unknown): string | undefined {
  return (e as { code?: string } | null)?.code;
}
function isRuleRefusal(e: unknown): e is LshError { return codeOf(e) === 'forbidden' || codeOf(e) === 'invalid'; }

/** The error text a failed first load of the open sheet / of the list set (cleared by the next success). */
let openLoadError: string | null = null;
let listLoadError: string | null = null;

const initial = {
  list: [] as Sheet[],
  version: null as number | string | null,
  attributeLimit: 0,
  discordLinked: true,
  requestsWaiting: 0,
  requestsVersion: 0,
  openId: null as number | null,
  opened: null as OpenSheet | null,
  lastRoll: null as Roll | null,
  changedElsewhere: false,
  error: null as string | null,
  revoked: null as number | null,
};

function withStats(sheet: Sheet, vida: number, fv: number): Sheet {
  return { ...sheet, data: { ...sheet.data, vida_atual: vida, forca_vontade_atual: fv } };
}

export const useSheets = create<SheetsState>((rawSet, get) => {
  const set = feedbackSet(rawSet);
  /** 403: the sheet is no longer ours to read: say why and let the screen go back. 400: only say why. */
  function refused(id: number, e: LshError, gone = false): void {
    set((e.code === 'forbidden' || gone) && get().openId === id
      ? { error: e.message, openId: null, opened: null, revoked: id, changedElsewhere: false }
      : { error: e.message });
  }

  /** Reads the open sheet again. A changed version while the edit form is dirty only raises the flag. */
  async function loadOpen(id: number, gen: number): Promise<void> {
    try {
      const detail = await api.get(id);
      if (gen !== generation || get().openId !== id) return;
      const before = get().opened;
      const changed = before !== null && before.sheet.id === id && before.sheet.version !== detail.sheet.version;
      set((s) => ({
        opened: { sheet: detail.sheet, explain: detail.explain, myRequest: detail.my_request ?? null },
        changedElsewhere: s.changedElsewhere || (editing && changed),
        error: openLoadError !== null && s.error === openLoadError ? null : s.error,
      }));
      openLoadError = null;
    } catch (e) {
      // 400 here: the sheet no longer exists, so it is treated like a 403
      if (gen === generation && isRuleRefusal(e)) refused(id, e, true);
      // other failures (network): keep what we have; the next event or resync retries. With nothing
      // to show yet, say so (the screen offers RETRY).
      else if (gen === generation && get().openId === id && get().opened === null) {
        openLoadError = (e as { message?: string } | null)?.message || 'Could not load the ficha.';
        set({ error: openLoadError });
      }
    }
  }

  async function refreshOnce(gen: number): Promise<void> {
    const openId = get().openId;
    const [lst] = await Promise.all([
      api.list().then((v) => v, () => null),
      openId !== null ? loadOpen(openId, gen) : Promise.resolve(),
    ]);
    if (gen !== generation) return;
    if (!lst) {
      // nothing loaded yet: say so (the FICHA tab offers RETRY); with a list on screen, or a sheet open, stay silent
      if (get().version === null && get().openId === null) {
        listLoadError = 'Could not load the fichas.';
        set({ error: listLoadError });
      }
      return;
    }
    set((s) => ({
      error: listLoadError !== null && s.error === listLoadError ? null : s.error,
      list: lst.sheets, version: lst.version, attributeLimit: lst.attribute_limit,
      discordLinked: lst.discord_linked, requestsWaiting: lst.requests_waiting,
    }));
    listLoadError = null;
  }

  /** The server's new current VIDA/FV on the list and the open sheet. */
  function applyStats(id: number, vida: number, fv: number): void {
    set((s) => ({
      list: s.list.map((x) => (x.id === id ? withStats(x, vida, fv) : x)),
      opened: s.opened && s.opened.sheet.id === id ? { ...s.opened, sheet: withStats(s.opened.sheet, vida, fv) } : s.opened,
    }));
  }

  /** A write that the server may refuse: remember 403/400 text, rethrow; afterwards refresh. */
  async function write<T>(id: number | null, run: () => Promise<T>, applied?: (result: T) => void): Promise<T> {
    const gen = generation;
    let out: T;
    try {
      out = await run();
    } catch (e) {
      if (gen === generation && isRuleRefusal(e)) {
        if (id !== null) refused(id, e); else set({ error: e.message });
      }
      throw e;
    }
    if (gen !== generation) return out;
    applied?.(out); // before the refresh, which must not re-read a sheet that is gone
    await get().refresh();
    return out;
  }

  return {
    ...initial,

    /** One refresh at a time; calls made meanwhile cause exactly one more pass, so an older
     *  answer can never overwrite a newer one. */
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

    async open(id) {
      const same = get().opened?.sheet.id === id;
      editing = false;
      openLoadError = null;
      set({ openId: id, error: null, revoked: null, changedElsewhere: false, opened: same ? get().opened : null,
        lastRoll: same ? get().lastRoll : null });
      await loadOpen(id, generation);
    },

    close(id) {
      if (id === undefined || get().openId === id) {
        editing = false;
        set({ openId: null, opened: null, changedElsewhere: false });
      }
    },

    setEditing(dirty) {
      editing = dirty;
      if (!dirty && get().changedElsewhere) set({ changedElsewhere: false });
    },

    clearError() {
      if (get().error !== null) set({ error: null });
    },

    adjust(id, dv, dfv) {
      const gen = generation;
      const run = async () => {
        if (gen !== generation) return;
        try {
          const r = await api.adjust(id, dv, dfv);
          if (gen === generation) applyStats(id, r.vida_atual, r.forca_vontade_atual);
        } catch (e) {
          if (gen === generation && isRuleRefusal(e)) refused(id, e);
          throw e;
        }
      };
      const p = adjustQueue.then(run, run);
      adjustQueue = p.catch(() => {}); // one failed tap must not stop the ones behind it
      return p;
    },

    async roll(id, key) {
      const gen = generation;
      let r: Roll;
      try {
        r = await api.roll(id, key);
      } catch (e) {
        if (gen === generation && isRuleRefusal(e)) refused(id, e);
        throw e;
      }
      if (gen === generation) set({ lastRoll: r });
      return r;
    },

    save: (id, changes) => write(id, () => api.update(id, changes), () => get().setEditing(false)),
    create: (values) => write(null, () => api.create(values)),

    remove: (id) => write<SheetResult | null>(id, () => api.remove(id), (result) => {
      if (!result?.pending) get().close(id);
    }),

    principal: (id) => write(id, () => api.principal(id)),
    setToken: (id, b64) => write(id, () => api.setToken(id, b64)),
    cancelRequest: (rid) => write(null, () => api.cancelRequest(rid)),
    decide: (rid, accept, note) => write(null, () => api.decide(rid, accept, note)),

    async onEvent(frame) {
      let f: Frame;
      if (typeof frame === 'string') {
        try { f = JSON.parse(frame); } catch { return; }
      } else {
        f = frame;
      }
      switch (f?.type) {
        case 'resync':
        case 'sheets':
        case 'sheet_request':
          set((s) => ({ requestsVersion: s.requestsVersion + 1 }));
          await get().refresh();
          return;
      }
    },

    reset() {
      openLoadError = null;
      listLoadError = null;
      generation += 1;
      refreshing = null;
      refreshAgain = false;
      adjustQueue = Promise.resolve();
      editing = false;
      set({ ...initial, list: [] });
    },
  };
});
