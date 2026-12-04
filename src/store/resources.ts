// Arsenal, cart, standard loadout, economy history, STORAGE and the open ficha's INVENTÁRIO, kept fresh
// by the `resources` live event. The server decides everything (prices, totals, locks, who owns a row);
// this only mirrors it. A refusal (400/403) keeps the screen as it was and only sets `error`; the one
// exception is the open ficha's inventory read refused with 403, which sets `inventoryRevoked`.
import { create } from 'zustand';
import * as api from '../api/resources';
import type { Arsenal, BuyResult, HistoryRow, Inventory, Storage } from '../api/resources';
import type { LshError } from '../api/client';

type Frame = { id?: number; type: string; data?: any };

type ResourcesState = {
  arsenal: Arsenal | null;
  history: HistoryRow[] | null;
  storage: Storage | null;
  /** The open ficha's INVENTÁRIO (null until `openInventory` loads it). */
  inventoryId: number | null;
  inventory: Inventory | null;
  /** What the last BUY said (items, where they went: "your STORAGE" without a main ficha). */
  lastBuy: BuyResult | null;
  /** The last refusal or failed load. One text for the whole area; clearError() when a new action starts. */
  error: string | null;
  /** The ficha whose inventory the server refused (403) while it was open: its screen goes back. */
  inventoryRevoked: number | null;
  loadArsenal(): Promise<void>;
  loadHistory(): Promise<void>;
  loadStorage(): Promise<void>;
  openInventory(sheetId: number): Promise<void>;
  closeInventory(sheetId?: number): void;
  clearError(): void;
  /** Cart taps are sent one by one, in order; one refused tap does not stop the ones behind it. */
  cartAdd(itemId: number): Promise<void>;
  cartRemove(itemId: number): Promise<void>;
  cartClear(): Promise<void>;
  buy(sheetId: number | null): Promise<BuyResult>;
  standardSave(): Promise<any>;
  standardApply(): Promise<any>;
  equip(row: number, equipped: boolean): Promise<any>;
  useItem(row: number): Promise<any>;
  setLoad(row: number, load: string): Promise<any>;
  donate(row: number, quantity: number): Promise<any>;
  store(row: number, quantity: number, shared: boolean): Promise<any>;
  take(storageId: number, sheetId: number, quantity: number): Promise<any>;
  /** Re-reads whatever is loaded, once (coalesced). */
  refresh(): Promise<void>;
  onEvent(frame: Frame | string): Promise<void>;
  reset(): void;
};

let generation = 0;
let refreshing: Promise<void> | null = null;
let refreshAgain = false;
let queue: Promise<unknown> = Promise.resolve();
let queued = 0;
// which screens asked for data (a failed first load is retried by the next event)
let want = { arsenal: false, history: false, storage: false };
let loadError: string | null = null;

const codeOf = (e: unknown): string | undefined => (e as { code?: string } | null)?.code;
const isRuleRefusal = (e: unknown): e is LshError => codeOf(e) === 'forbidden' || codeOf(e) === 'invalid';
const messageOf = (e: unknown, fallback: string): string => (e as { message?: string } | null)?.message || fallback;

const initial = {
  arsenal: null as Arsenal | null,
  history: null as HistoryRow[] | null,
  storage: null as Storage | null,
  inventoryId: null as number | null,
  inventory: null as Inventory | null,
  lastBuy: null as BuyResult | null,
  error: null as string | null,
  inventoryRevoked: null as number | null,
};

export const useResources = create<ResourcesState>((set, get) => {
  /** A read that nobody has shown yet fails loudly (RETRY); one with data on screen stays silent. */
  function readFailed(gen: number, e: unknown, shown: boolean, what: string): void {
    if (gen !== generation || shown) return;
    loadError = isRuleRefusal(e) ? e.message : `Could not load the ${what}.`;
    set({ error: loadError });
  }

  async function loadInventory(id: number, gen: number): Promise<void> {
    try {
      const inv = await api.inventory(id);
      if (gen !== generation || get().inventoryId !== id) return;
      set((s) => ({ inventory: inv, error: loadError !== null && s.error === loadError ? null : s.error }));
      loadError = null;
    } catch (e) {
      if (gen !== generation || get().inventoryId !== id) return;
      if (codeOf(e) === 'forbidden') set({ error: messageOf(e, ''), inventoryId: null, inventory: null, inventoryRevoked: id });
      else readFailed(gen, e, get().inventory !== null, 'inventory');
    }
  }

  async function refreshOnce(gen: number): Promise<void> {
    const id = get().inventoryId;
    const done = <T,>(p: Promise<T>, apply: (v: T) => void, what: string, shown: () => boolean) =>
      p.then((v) => {
        if (gen !== generation) return;
        apply(v);
        if (loadError !== null && get().error === loadError) set({ error: null });
        loadError = null;
      }, (e) => readFailed(gen, e, shown(), what));
    await Promise.all([
      want.arsenal ? done(api.arsenal(), (v) => set({ arsenal: v }), 'arsenal', () => get().arsenal !== null) : null,
      want.history ? done(api.history(), (v) => set({ history: v }), 'history', () => get().history !== null) : null,
      want.storage ? done(api.storage(), (v) => set({ storage: v }), 'storage', () => get().storage !== null) : null,
      id !== null ? loadInventory(id, gen) : null,
    ]);
  }

  /** One request at a time, in the order of the taps; a failed one does not stop the rest. The screen is
   *  re-read once, when the last queued tap is done. */
  function enqueue<T>(run: () => Promise<T>): Promise<T> {
    const gen = generation;
    queued += 1;
    const task = async (): Promise<T> => {
      try {
        if (gen !== generation) throw new Error('reset');
        return await run();
      } catch (e) {
        if (gen === generation && isRuleRefusal(e)) set({ error: e.message });
        throw e;
      } finally {
        queued -= 1;
        if (queued === 0 && gen === generation) void get().refresh();
      }
    };
    const p = queue.then(task, task);
    queue = p.catch(() => {});
    return p;
  }

  /** A single write (equip, donate, ...): a refusal only sets the text; success re-reads what is loaded. */
  async function write<T>(run: () => Promise<T>): Promise<T> {
    const gen = generation;
    let out: T;
    try {
      out = await run();
    } catch (e) {
      if (gen === generation && isRuleRefusal(e)) set({ error: e.message });
      throw e;
    }
    if (gen === generation) await get().refresh();
    return out;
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

    async loadArsenal() { want.arsenal = true; await get().refresh(); },
    async loadHistory() { want.history = true; await get().refresh(); },
    async loadStorage() { want.storage = true; await get().refresh(); },

    async openInventory(sheetId) {
      const same = get().inventoryId === sheetId;
      loadError = null;
      set({ inventoryId: sheetId, error: null, inventoryRevoked: null, inventory: same ? get().inventory : null });
      await loadInventory(sheetId, generation);
    },

    closeInventory(sheetId) {
      if (sheetId === undefined || get().inventoryId === sheetId) set({ inventoryId: null, inventory: null });
    },

    clearError() {
      if (get().error !== null) set({ error: null });
    },

    cartAdd: (itemId) => enqueue(() => api.cartAdd(itemId)),
    cartRemove: (itemId) => enqueue(() => api.cartRemove(itemId)),
    cartClear: () => enqueue(() => api.cartClear()),

    // BUY waits for the cart taps before it; a refusal (400: over budget, empty cart...) keeps the cart and
    // the balances exactly as they were, and only sets `error`.
    buy: (sheetId) => enqueue(async () => {
      const gen = generation;
      const r = await api.buy(sheetId);
      if (gen === generation) set({ lastBuy: r });
      return r;
    }),
    standardSave: () => enqueue(() => api.standardSave()),
    standardApply: () => enqueue(() => api.standardApply()),

    equip: (row, equipped) => write(() => api.equip(row, equipped)),
    useItem: (row) => write(() => api.useItem(row)),
    setLoad: (row, load) => write(() => api.setLoad(row, load)),
    donate: (row, quantity) => write(() => api.donate(row, quantity)),
    store: (row, quantity, shared) => write(() => api.store(row, quantity, shared)),
    take: (storageId, sheetId, quantity) => write(() => api.take(storageId, sheetId, quantity)),

    async onEvent(frame) {
      let f: Frame;
      if (typeof frame === 'string') {
        try { f = JSON.parse(frame); } catch { return; }
      } else {
        f = frame;
      }
      if (f?.type === 'resources' || f?.type === 'resync') await get().refresh();
    },

    reset() {
      generation += 1;
      refreshing = null;
      refreshAgain = false;
      queue = Promise.resolve();
      queued = 0;
      want = { arsenal: false, history: false, storage: false };
      loadError = null;
      set({ ...initial });
    },
  };
});
