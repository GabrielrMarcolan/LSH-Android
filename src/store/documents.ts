// DOCUMENTS state (list, the open document, the trash), kept fresh by the `documents` live event. The server
// decides everything (who sees / edits / deletes, clearance limits); this only mirrors what it says. A
// refusal (403) or a vanished document (400) while a document is open closes it and keeps the server's
// text in `error`, so its screen goes back to the list; other refusals only set `error`.
import { feedbackSet } from '../ui/feedback';
import { create } from 'zustand';
import * as api from '../api/documents';
import type { FromTemplate, Template, TemplateSave, DocumentEdit, DocumentForm, DocumentFull, DocumentRow, EditResult, HistoryRow, NewDocument } from '../api/documents';
import type { LshError } from '../api/client';

type Frame = { id?: number; type: string; data?: any };

type DocumentsState = {
  list: DocumentRow[] | null;
  canManageTemplates: boolean;
  isAdmin: boolean;
  query: string;
  typeFilter: string;
  form: DocumentForm | null;
  openId: number | null;
  opened: DocumentFull | null;
  history: HistoryRow[] | null;
  trash: DocumentRow[] | null;
  error: string | null;
  /** A green result for the list screen (a document created from a template). */
  notice: string | null;
  templates: Template[] | null;
  loadTemplates(): Promise<void>;
  createFromTemplate(name: string, values: FromTemplate): Promise<number>;
  saveTemplate(name: string, values: TemplateSave): Promise<number>;
  removeTemplate(name: string): Promise<boolean>;
  setNotice(text: string | null): void;
  /** The list could not be read and there is nothing to show yet. */
  loadError: string | null;
  /** The document the server refused (or that is gone) while it was open: its screen goes back. */
  revoked: number | null;
  setFilter(query: string, typeFilter: string): Promise<void>;
  /** The list screen is shown (true) or left (false): only a shown list is re-read on events. */
  watchList(on: boolean): void;
  watchTrash(on: boolean): void;
  loadForm(): Promise<void>;
  refresh(): Promise<void>;
  open(id: number): Promise<void>;
  close(id?: number): void;
  loadHistory(id: number): Promise<void>;
  clearError(): void;
  create(values: NewDocument): Promise<number>;
  save(id: number, values: DocumentEdit): Promise<EditResult>;
  remove(id: number): Promise<void>;
  restore(id: number): Promise<boolean>;
  onEvent(frame: Frame | string): Promise<void>;
  reset(): void;
};

let generation = 0;
let refreshing: Promise<void> | null = null;
let refreshAgain = false;
let watchingList = false;
let watchingTrash = false;

const codeOf = (e: unknown): string | undefined => (e as { code?: string } | null)?.code;
const isRuleRefusal = (e: unknown): e is LshError => codeOf(e) === 'forbidden' || codeOf(e) === 'invalid';

const initial = {
  list: null as DocumentRow[] | null,
  canManageTemplates: false,
  isAdmin: false,
  query: '',
  typeFilter: '',
  form: null as DocumentForm | null,
  openId: null as number | null,
  opened: null as DocumentFull | null,
  history: null as HistoryRow[] | null,
  trash: null as DocumentRow[] | null,
  error: null as string | null,
  notice: null as string | null,
  templates: null as Template[] | null,
  loadError: null as string | null,
  revoked: null as number | null,
};

export const useDocuments = create<DocumentsState>((rawSet, get) => {
  const set = feedbackSet(rawSet);
  /** 403 (or a 400 on a read: gone): the document is no longer ours; the screen goes back. 400 on a write: only say why. */
  function refused(id: number, e: LshError, gone = false): void {
    set((e.code === 'forbidden' || gone) && get().openId === id
      ? { error: e.message, openId: null, opened: null, history: null, revoked: id }
      : { error: e.message });
  }

  async function loadOpen(id: number, gen: number): Promise<void> {
    try {
      const doc = await api.get(id);
      if (gen === generation && get().openId === id) set({ opened: doc });
    } catch (e) {
      if (gen !== generation) return;
      if (isRuleRefusal(e)) refused(id, e, true);
      else if (get().openId === id && get().opened === null) set({ error: (e as Error).message || 'Could not load the document.' });
    }
  }

  async function refreshOnce(gen: number): Promise<void> {
    const openId = get().openId;
    const [lst, tr] = await Promise.all([
      watchingList ? api.list(get().query, get().typeFilter).then((v) => v, (e) => e as Error) : null,
      watchingTrash ? api.trash().then((v) => v, (e) => e as Error) : null,
      openId !== null ? loadOpen(openId, gen) : null,
    ]);
    if (gen !== generation) return;
    if (lst instanceof Error) {
      if (get().list === null) set({ loadError: isRuleRefusal(lst) ? lst.message : 'Could not load the documents.' });
    } else if (lst) {
      set({ list: lst.documents, canManageTemplates: lst.can_manage_templates, isAdmin: lst.is_admin, loadError: null });
    }
    if (tr instanceof Error) {
      if (get().trash === null) set({ loadError: isRuleRefusal(tr) ? tr.message : 'Could not load the trash.' });
    } else if (tr) {
      set({ trash: tr, loadError: null });
    }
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

    async setFilter(query, typeFilter) {
      set({ query, typeFilter });
      await get().refresh();
    },

    watchList(on) { watchingList = on; },
    watchTrash(on) { watchingTrash = on; },

    async loadForm() {
      const gen = generation;
      try {
        const f = await api.form();
        if (gen === generation) set({ form: f });
      } catch (e) {
        if (gen === generation) set({ error: (e as Error).message || 'Could not load the form.' });
      }
    },

    async open(id) {
      const same = get().opened?.id === id;
      set({ openId: id, error: null, revoked: null, opened: same ? get().opened : null, history: null });
      await loadOpen(id, generation);
    },

    close(id) {
      if (id === undefined || get().openId === id) set({ openId: null, opened: null, history: null });
    },

    async loadHistory(id) {
      const gen = generation;
      try {
        const h = await api.history(id);
        if (gen === generation && get().openId === id) set({ history: h });
      } catch (e) {
        if (gen === generation && isRuleRefusal(e)) set({ error: e.message });
        throw e;
      }
    },

    async loadTemplates() {
      const gen = generation;
      try {
        const t = await api.templates();
        if (gen === generation) set({ templates: t });
      } catch (e) {
        if (gen === generation) set({ error: (e as Error).message || 'Could not load the templates.' });
      }
    },

    setNotice(text) { set({ notice: text }); },

    clearError() {
      if (get().error !== null) set({ error: null });
    },

    create: (values) => write(null, () => api.create(values)),
    save: (id, values) => write(id, () => api.update(id, values)),
    remove: (id) => write<void>(id, () => api.remove(id), () => get().close(id)),
    createFromTemplate: (name, values) => write(null, () => api.createFromTemplate(name, values)),
    saveTemplate: (name, values) => write(null, () => api.saveTemplate(name, values), () => { void get().loadTemplates(); }),
    removeTemplate: (name) => write(null, () => api.deleteTemplate(name), () => { void get().loadTemplates(); }),
    restore: (id) => write(null, () => api.restore(id)),

    async onEvent(frame) {
      let f: Frame;
      if (typeof frame === 'string') {
        try { f = JSON.parse(frame); } catch { return; }
      } else {
        f = frame;
      }
      if (f?.type === 'documents' || f?.type === 'resync') await get().refresh();
    },

    reset() {
      generation += 1;
      refreshing = null;
      refreshAgain = false;
      watchingList = false;
      watchingTrash = false;
      set({ ...initial });
    },
  };
});
