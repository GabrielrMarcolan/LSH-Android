// GM economy, arsenal catalog, item types, give / remove and research state (admin only: the server refuses
// anyone else with 403 and its own text). Same patterns as the people store: a generation counter drops answers
// of a previous session, every write goes through write() which keeps a refusal's text in `error` and rethrows, and
// a cleanup clears only its own screen's state. The server decides everything; this mirrors what it says.
import { feedbackSet } from '../ui/feedback';
import { create } from 'zustand';
import * as api from '../api/gm';
import type {
  ArsenalCatalog, EconomyView, ItemType, ItemTypeChoices, ItemTypeValues, ItemValues, LedgerRow, NodeForm, UserRow,
} from '../api/gm';
import type { ResearchState } from '../api/resources';
import type { LshError } from '../api/client';
import { useResources } from './resources';

type CatalogState = {
  economy: EconomyView | null;
  history: { userId: number; rows: LedgerRow[] } | null;
  arsenal: ArsenalCatalog | null;
  itemTypes: ItemType[] | null;
  typeChoices: ItemTypeChoices | null;
  operators: UserRow[] | null;
  research: { userId: number; state: ResearchState } | null;
  nodeForm: NodeForm | null;
  error: string | null;
  notice: string | null;
  loadError: string | null;
  loadEconomy(): Promise<void>;
  loadHistory(userId: number): Promise<void>;
  clearHistory(): void;
  adjust(userId: number, currency: string, amount: string, reason: string): Promise<void>;
  loadArsenal(): Promise<void>;
  saveItem(id: number | null, values: ItemValues): Promise<void>;
  deleteItem(id: number): Promise<void>;
  setTierGrade(tier: number, grade: string): Promise<void>;
  setGradeLimit(grade: string, tier: number, max: number | null): Promise<void>;
  loadItemTypes(): Promise<void>;
  saveType(id: number | null, values: ItemTypeValues): Promise<void>;
  deleteType(id: number): Promise<void>;
  giveItem(sheetId: number, typeId: number, quantity: number, source: string): Promise<void>;
  removeItem(row: number, quantity: number): Promise<void>;
  loadOperators(): Promise<void>;
  loadResearch(userId: number): Promise<void>;
  clearResearch(): void;
  grant(userId: number, key: string, choice?: string): Promise<void>;
  revoke(userId: number, key: string): Promise<void>;
  saveNode(userId: number, key: string, name: string, effect: string, dataCost: number, attrCost: string): Promise<void>;
  clearError(): void;
  setNotice(text: string | null): void;
  /** An open screen asks to be kept fresh: a `resources` frame (or a resync) re-reads its data until it releases. */
  watch(area: WatchArea, on: boolean): void;
  onEvent(frame: { type?: string } | string): Promise<void>;
  reset(): void;
};

export type WatchArea = 'economy' | 'arsenal' | 'itemTypes';
const watching: Record<WatchArea, number> = { economy: 0, arsenal: 0, itemTypes: 0 };

let generation = 0;

const codeOf = (e: unknown): string | undefined => (e as { code?: string } | null)?.code;
const isRuleRefusal = (e: unknown): e is LshError => codeOf(e) === 'forbidden' || codeOf(e) === 'invalid';

const initial = {
  economy: null as EconomyView | null,
  history: null as CatalogState['history'],
  arsenal: null as ArsenalCatalog | null,
  itemTypes: null as ItemType[] | null,
  typeChoices: null as ItemTypeChoices | null,
  operators: null as UserRow[] | null,
  research: null as CatalogState['research'],
  nodeForm: null as NodeForm | null,
  error: null as string | null,
  notice: null as string | null,
  loadError: null as string | null,
};

export const useGmCatalog = create<CatalogState>((rawSet, get) => {
  const set = feedbackSet(rawSet);
  /** A read: the answer is dropped when the session changed; a refusal keeps the server's text in `loadError`
   *  (only while there is nothing to show yet), anything else a generic text. */
  async function read<T>(run: () => Promise<T>, apply: (v: T) => void, shown: () => boolean, what: string): Promise<void> {
    const gen = generation;
    try {
      const v = await run();
      if (gen === generation) { apply(v); set({ loadError: null }); }
    } catch (e) {
      if (gen !== generation) return;
      if (!shown()) set({ loadError: isRuleRefusal(e) ? e.message : `Could not load ${what}.` });
    }
  }

  /** A write: whatever fails (a refusal, a timeout, the PC unreachable, a 500) keeps its text in `error` (unless the
   *  session was reset meanwhile) and rethrows. `onFail` (a re-read after a refusal, e.g. the item vanished) runs
   *  before the rethrow; on success run `applied`, then `after` (a re-read). `quiet` (GIVE / REMOVE: the ficha
   *  screen reports its own result) leaves the store's error and notice alone. */
  async function write<T>(
    run: () => Promise<T>, notice: string, after: () => Promise<void>, applied?: (r: T) => void,
    opts: { onFail?: () => Promise<void>; quiet?: boolean } = {},
  ): Promise<void> {
    const gen = generation;
    let out: T;
    try {
      out = await run();
    } catch (e) {
      if (gen === generation) {
        if (!opts.quiet) set({ error: (e as { message?: string } | null)?.message || 'Could not reach the PC.' });
        if (opts.onFail && isRuleRefusal(e)) { try { await opts.onFail(); } catch { /* the list keeps what it had */ } }
      }
      throw e;
    }
    if (gen !== generation) return;
    applied?.(out);
    if (!opts.quiet) set({ notice });
    await after();
  }

  const reArsenal = () => get().loadArsenal();
  const reTypes = () => get().loadItemTypes();

  return {
    ...initial,

    loadEconomy: () => read(api.economy, (economy) => set({ economy }), () => get().economy !== null, 'the economy'),
    loadHistory: (userId) => read(() => api.economyHistory(userId), (rows) => set({ history: { userId, rows } }), () => get().history?.userId === userId, 'the history'),
    clearHistory() { set({ history: null }); },
    adjust: (userId, currency, amount, reason) => write(
      () => api.adjustEconomy(userId, currency, amount, reason),
      'Balance adjusted.',
      async () => { await get().loadEconomy(); if (get().history?.userId === userId) await get().loadHistory(userId); },
    ),

    loadArsenal: () => read(api.arsenalCatalog, (arsenal) => set({ arsenal }), () => get().arsenal !== null, 'the arsenal'),
    saveItem: (id, values) => write(
      () => (id === null ? api.createArsenalItem(values) : api.updateArsenalItem(id, values)),
      id === null ? 'Item created.' : 'Item saved.', reArsenal, undefined,
      { onFail: id === null ? undefined : reArsenal },       // (a refused edit: the item may be gone: the list says so)
    ),
    deleteItem: (id) => write(() => api.deleteArsenalItem(id), 'Item deleted.', reArsenal),
    setTierGrade: (tier, grade) => write(() => api.setTierGrade(tier, grade), 'Access rule saved.', reArsenal),
    setGradeLimit: (grade, tier, max) => write(() => api.setGradeLimit(grade, tier, max), 'Limit saved.', reArsenal),

    loadItemTypes: () => read(api.itemTypes, (list) => set({ itemTypes: list.items, typeChoices: { kinds: list.kinds, slots: list.slots } }), () => get().itemTypes !== null, 'the item catalog'),
    saveType: (id, values) => write(
      () => (id === null ? api.createItemType(values) : api.updateItemType(id, values)),
      id === null ? 'Item created.' : 'Item saved.', reTypes, undefined,
      { onFail: id === null ? undefined : reTypes },
    ),
    async deleteType(id) {
      let result = '';
      await write(() => api.deleteItemType(id), '', reTypes, (r) => { result = r; });
      set({ notice: result === 'retired' ? 'Item retired (it is in use).' : 'Item deleted.' });
    },

    // GIVE / REMOVE act on a ficha's inventory: afterwards the player inventory view is re-read.
    giveItem: (sheetId, typeId, quantity, source) => write(
      () => api.giveItem(sheetId, typeId, quantity, source), '', () => useResources.getState().refresh(), undefined, { quiet: true },
    ),
    removeItem: (row, quantity) => write(
      () => api.removeItem(row, quantity), '', () => useResources.getState().refresh(), undefined, { quiet: true },
    ),

    loadOperators: () => read(api.users, (rows) => set({ operators: rows.filter((u) => u.active) }), () => get().operators !== null, 'the operators'),
    loadResearch: async (userId) => {
      await read(
        () => Promise.all([api.researchOf(userId), get().nodeForm ? Promise.resolve(get().nodeForm) : api.researchForm()]),
        ([state, form]) => set({ research: { userId, state }, nodeForm: form }),
        () => get().research?.userId === userId, 'the research',
      );
    },
    clearResearch() { set({ research: null }); },
    grant: (userId, key, choice) => write(
      () => api.grantResearch(userId, key, choice), 'Research granted.', () => get().loadResearch(userId),
    ),
    revoke: (userId, key) => write(
      () => api.revokeResearch(userId, key), 'Research removed.', () => get().loadResearch(userId),
    ),
    saveNode: (userId, key, name, effect, dataCost, attrCost) => write(
      () => api.saveNode(key, name, effect, dataCost, attrCost), 'Research saved.', () => get().loadResearch(userId),
    ),

    clearError() { if (get().error !== null) set({ error: null }); },
    setNotice(text) { set({ notice: text }); },

    watch(area, on) { watching[area] = Math.max(0, watching[area] + (on ? 1 : -1)); },

    async onEvent(frame) {
      let f: { type?: string };
      if (typeof frame === 'string') {
        try { f = JSON.parse(frame); } catch { return; }
      } else {
        f = frame;
      }
      if (f?.type !== 'resources' && f?.type !== 'resync') return;
      const tasks: Promise<unknown>[] = [];
      if (watching.economy > 0) {
        tasks.push(get().loadEconomy());
        const h = get().history;
        if (h) tasks.push(get().loadHistory(h.userId));
      }
      if (watching.arsenal > 0) tasks.push(get().loadArsenal());
      if (watching.itemTypes > 0) tasks.push(get().loadItemTypes());
      await Promise.all(tasks.map((p) => p.catch(() => {})));
    },

    reset() {
      generation += 1;
      watching.economy = 0; watching.arsenal = 0; watching.itemTypes = 0;
      set({ ...initial });
    },
  };
});
