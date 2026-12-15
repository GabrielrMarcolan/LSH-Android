// GM area state (the menu's caps and counts, USERS and the open account), kept fresh by the `users` live event.
// The server decides everything (who may manage whom); this only mirrors what it says. A refusal (403) or a
// vanished account (400) while an account is open closes it and keeps the server's text in `error`, so its
// screen goes back to the list. PASSWORDS ARE NEVER HELD HERE: create / save pass the form's password straight to
// the one request and keep nothing of it.
import { feedbackSet } from '../ui/feedback';
import { create } from 'zustand';
import * as api from '../api/gm';
import type { AccountValues, GmMenu, PhoneSession, UserForm, UserRow } from '../api/gm';
import type { LshError } from '../api/client';

type Frame = { id?: number; type: string; data?: any };

type GmState = {
  menu: GmMenu | null;
  /** The menu was asked and refused (not a GM): the MAIS entry stays hidden. */
  menuRefused: boolean;
  /** Why the menu could not be read (the server's refusal or a connection text). */
  menuError: string | null;
  users: UserRow[] | null;
  form: UserForm | null;
  openId: number | null;
  phones: PhoneSession[] | null;
  error: string | null;
  notice: string | null;
  loadError: string | null;
  /** The account the server refused (or that is gone) while it was open: its screen goes back. */
  revoked: number | null;
  /** The USERS list was refused (the caller lost the manager rights): its screen goes back. */
  listRefused: boolean;
  loadMenu(): Promise<void>;
  watchUsers(on: boolean): void;
  refresh(): Promise<void>;
  loadForm(): Promise<void>;
  /** Opens the edit form of an account (loads its choices and defaults). */
  open(id: number): Promise<void>;
  close(id?: number): void;
  loadPhones(id: number, quiet?: boolean): Promise<void>;
  clearError(): void;
  setNotice(text: string | null): void;
  createUser(username: string, values: AccountValues): Promise<number>;
  saveUser(id: number, values: AccountValues): Promise<void>;
  deactivateUser(id: number): Promise<void>;
  revokePhone(userId: number, sid: number): Promise<void>;
  onEvent(frame: Frame | string): Promise<void>;
  reset(): void;
};

let generation = 0;
let refreshing: Promise<void> | null = null;
let refreshAgain = false;
let watchingUsers = false;

const codeOf = (e: unknown): string | undefined => (e as { code?: string } | null)?.code;
const isRuleRefusal = (e: unknown): e is LshError => codeOf(e) === 'forbidden' || codeOf(e) === 'invalid';

const initial = {
  menu: null as GmMenu | null,
  menuRefused: false,
  menuError: null as string | null,
  users: null as UserRow[] | null,
  form: null as UserForm | null,
  openId: null as number | null,
  phones: null as PhoneSession[] | null,
  error: null as string | null,
  notice: null as string | null,
  loadError: null as string | null,
  revoked: null as number | null,
  listRefused: false,
};

export const useGm = create<GmState>((rawSet, get) => {
  const set = feedbackSet(rawSet);
  /** The open account is no longer ours: its screen goes back (403 any time, 400 on a read: gone). A 400 on a write only says why. */
  function refused(id: number, e: LshError, gone = false): void {
    set((e.code === 'forbidden' || gone) && get().openId === id
      ? { error: e.message, openId: null, form: null, phones: null, revoked: id }
      : { error: e.message });
  }

  async function refreshOnce(gen: number): Promise<void> {
    // (a refused non-GM has nothing to refresh in the menu: skip the call)
    const [lst, men] = await Promise.all([
      watchingUsers ? api.users().then((v) => v, (e) => e as Error) : null,
      get().menuRefused ? null : api.menu().then((v) => v, (e) => e as Error),
    ]);
    if (gen !== generation) return;
    if (lst instanceof Error) {
      if (codeOf(lst) === 'forbidden') set({ users: null, listRefused: true, error: lst.message, loadError: lst.message });
      else if (get().users === null) set({ loadError: isRuleRefusal(lst) ? lst.message : 'Could not load the accounts.' });
    } else if (lst) {
      set({ users: lst, loadError: null, listRefused: false });
    }
    if (men instanceof Error) menuFailed(men);
    else if (men) set({ menu: men, menuRefused: false, menuError: null });
  }

  function menuFailed(e: Error): void {
    const text = e.message || 'Could not load the GM menu.';
    if (codeOf(e) === 'forbidden') set({ menu: null, menuRefused: true, menuError: text });
    else if (get().menu === null) set({ menuError: text });
  }

  /** A write the server may refuse: remember the text, rethrow; afterwards refresh. */
  async function write<T>(id: number | null, run: () => Promise<T>, applied?: (r: T) => void): Promise<T> {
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
    applied?.(out);
    await get().refresh();
    return out;
  }

  return {
    ...initial,

    async loadMenu() {
      const gen = generation;
      try {
        const m = await api.menu();
        if (gen === generation) set({ menu: m, menuRefused: false, menuError: null });
      } catch (e) {
        if (gen === generation) menuFailed(e as Error);
      }
    },

    /** One refresh at a time; calls made meanwhile cause exactly one more pass. */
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

    watchUsers(on) {
      watchingUsers = on;
      if (on && get().listRefused) set({ listRefused: false });
    },

    async loadForm() {
      const gen = generation;
      try {
        const f = await api.userForm();
        if (gen === generation) set({ form: f });
      } catch (e) {
        if (gen === generation) set({ error: (e as Error).message || 'Could not load the form.' });
      }
    },

    async open(id) {
      const gen = generation;
      set({ openId: id, error: null, revoked: null, form: null, phones: null });
      try {
        const f = await api.userForm(id);
        if (gen === generation && get().openId === id) set({ form: f });
      } catch (e) {
        if (gen !== generation) return;
        if (isRuleRefusal(e)) refused(id, e, true);
        else if (get().openId === id) set({ error: (e as Error).message || 'Could not load the account.' });
      }
    },

    close(id) {
      if (id === undefined || get().openId === id) set({ openId: null, form: null, phones: null });
    },

    /** The phones list is admin-only: a refusal here only says why (toast unless `quiet`), it never closes the account. */
    async loadPhones(id, quiet = false) {
      const gen = generation;
      try {
        const p = await api.phones(id);
        if (gen === generation && get().openId === id) set({ phones: p });
      } catch (e) {
        if (gen !== generation) return;
        if (!quiet) set({ error: (e as Error).message || 'Could not load the phones.' });
      }
    },

    clearError() {
      if (get().error !== null) set({ error: null });
    },

    setNotice(text) { set({ notice: text }); },

    createUser: (username, values) => write(null, () => api.createUser(username, values), () => set({ notice: 'Account created.' })),
    saveUser: (id, values) => write<void>(id, () => api.updateUser(id, values), () => set({ notice: 'Account saved.' })),
    deactivateUser: (id) => write<void>(id, () => api.deactivateUser(id), () => { get().close(id); set({ notice: 'Account deactivated.' }); }),

    async revokePhone(userId, sid) {
      const gen = generation;
      try {
        await api.revokePhone(sid);
      } catch (e) {
        if (gen === generation && isRuleRefusal(e)) {
          set({ error: e.message });
          await get().loadPhones(userId, true);     // (it may already be gone: show the real list)
        }
        throw e;
      }
      if (gen !== generation) return;
      set({ notice: 'Phone session revoked.' });
      await get().loadPhones(userId);
    },

    async onEvent(frame) {
      let f: Frame;
      if (typeof frame === 'string') {
        try { f = JSON.parse(frame); } catch { return; }
      } else {
        f = frame;
      }
      if (f?.type === 'users' || f?.type === 'resync') {
        await get().refresh();
        const id = get().openId;
        if (id !== null && f.type === 'users' && get().menu?.is_admin) await get().loadPhones(id, true);
      }
    },

    reset() {
      generation += 1;
      refreshing = null;
      refreshAgain = false;
      watchingUsers = false;
      set({ ...initial });
    },
  };
});
