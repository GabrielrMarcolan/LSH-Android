// Chat state, kept fresh by the live events of the phone service. The server decides everything;
// this only mirrors what it says. A 403/400 on the open chat closes it and shows the server's text.
import { feedbackSet } from '../ui/feedback';
import { create } from 'zustand';
import * as api from '../api/chat';
import type { ChatMeta, Conversation, Message, OutgoingAttachment } from '../api/chat';
import type { LshError } from '../api/client';
import { clearAvatars } from '../chat/avatars';
import * as link from '../native/link';
import { useSession } from './session';

const REFRESH_DEBOUNCE_MS = 300;
/** The server's page size for `messages(cid, after)`; a full page means there may be more. */
const PAGE_SIZE = 100;
const MAX_PAGES = 20;

type Frame = { id?: number; type: string; data?: any };

type ChatState = {
  conversations: Conversation[];
  meta: ChatMeta | null;
  openId: number | null;
  messages: Record<number, Message[]>;
  typing: Record<number, string[]>;
  online: number[];
  unreadNotifications: number;
  error: string | null;
  /** The conversation the server refused (403) while it was open: its screen goes back. Not set by close(). */
  revoked: number | null;
  /** The app is in front (AppState active). While not, a chat left open is not being read. */
  appActive: boolean;
  setAppActive(active: boolean): void;
  refresh(): Promise<void>;
  open(cid: number): Promise<void>;
  /** `cid`: close only if that conversation is the open one (a replaced screen closes late). */
  close(cid?: number): void;
  loadNewer(cid: number): Promise<void>;
  send(cid: number, text: string, attachments: OutgoingAttachment[], clientId?: string): Promise<void>;
  react(mid: number, emoji: string): Promise<void>;
  onEvent(frame: Frame | string): Promise<void>;
  reset(): void;
};

export function totalUnread(state: Pick<ChatState, 'conversations'>): number {
  return state.conversations.reduce((sum, c) => sum + (c.unread_count || 0), 0);
}

/** Merges by id (incoming wins: reactions change), sorted by id. */
function merge(old: Message[] | undefined, incoming: Message[]): Message[] {
  const byId = new Map<number, Message>();
  for (const m of old ?? []) byId.set(m.id, m);
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

// Module state that is not UI: a generation (a reset makes late answers harmless), the debounce
// timer, and the per-conversation fetch guards.
let generation = 0;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
const running = new Map<number, Promise<void>>();
const again = new Set<number>();
let refreshing: Promise<void> | null = null;
let refreshAgain = false;

function codeOf(e: unknown): string | undefined {
  return (e as { code?: string } | null)?.code;
}
function isRuleRefusal(e: unknown): e is LshError { return codeOf(e) === 'forbidden' || codeOf(e) === 'invalid'; }

const initial = {
  conversations: [] as Conversation[],
  meta: null as ChatMeta | null,
  openId: null as number | null,
  messages: {} as Record<number, Message[]>,
  typing: {} as Record<number, string[]>,
  online: [] as number[],
  unreadNotifications: 0,
  error: null as string | null,
  revoked: null as number | null,
};

export const useChat = create<ChatState>((rawSet, get) => {
  const set = feedbackSet(rawSet);
  /** 403: the chat is no longer ours to read: say why and let the screen go back. 400: only say why. */
  function refused(cid: number, e: LshError): void {
    set(e.code === 'forbidden' && get().openId === cid ? { error: e.message, openId: null, revoked: cid } : { error: e.message });
  }

  function applyMessages(cid: number, incoming: Message[], replace: boolean, marked: boolean): void {
    set((s) => ({
      messages: { ...s.messages, [cid]: replace ? merge(undefined, incoming) : merge(s.messages[cid], incoming) },
      // the server marked the chat read (not while the app is in the background: the chat is not seen)
      conversations: marked ? s.conversations.map((c) => (c.id === cid && s.openId === cid ? { ...c, unread_count: 0 } : c)) : s.conversations,
    }));
  }

  /** Fetches what is newer than the last known message, page by page (the server returns at most
   *  100, oldest first, and marks the chat read up to its newest message). */
  async function fetchNewer(cid: number, gen: number): Promise<void> {
    const have = get().messages[cid];
    let after = have && have.length ? have[have.length - 1].id : undefined;
    const mark = get().appActive;
    try {
      for (let page = 0; page < MAX_PAGES; page++) {
        const incoming = await api.messages(cid, after, { mark });
        if (gen !== generation) return;
        applyMessages(cid, incoming, false, mark);
        if (after === undefined || incoming.length < PAGE_SIZE) return;
        after = incoming.reduce((m, x) => Math.max(m, x.id), after);
      }
      // Too far behind: drop the old list and show the latest page instead.
      const latest = await api.messages(cid, undefined, { mark });
      if (gen !== generation) return;
      applyMessages(cid, latest, true, mark);
    } catch (e) {
      if (gen !== generation) return;
      if (isRuleRefusal(e)) refused(cid, e);
      // other failures (network): keep what we have; the next event or resync retries
    }
  }

  async function reloadOpen(cid: number): Promise<void> {
    const gen = generation;
    try {
      const latest = await api.messages(cid, undefined, { mark: get().appActive });
      if (gen !== generation) return;
      set((s) => ({ messages: { ...s.messages, [cid]: merge(s.messages[cid], latest) } }));
    } catch (e) {
      if (gen === generation && isRuleRefusal(e)) refused(cid, e);
    }
  }

  async function refreshOnce(gen: number): Promise<void> {
    const [convs, meta, online, notes] = await Promise.allSettled([
      api.conversations(),
      get().meta ? Promise.resolve(get().meta as ChatMeta) : api.meta(),
      api.presence(),
      api.notifications(true),
    ]);
    if (gen !== generation) return;
    const patch: Partial<ChatState> = {};
    if (convs.status === 'fulfilled') patch.conversations = convs.value;
    if (meta.status === 'fulfilled') patch.meta = meta.value;
    if (online.status === 'fulfilled') patch.online = online.value;
    if (notes.status === 'fulfilled') patch.unreadNotifications = notes.value.unread;
    set(patch);
  }

  return {
    ...initial,
    appActive: true,

    /** Back in front with a chat open: now it is seen, so load (marking), mark read, drop its notification. */
    setAppActive(active) {
      const was = get().appActive;
      if (was === active) return;
      set({ appActive: active });
      const cid = get().openId;
      if (!active || cid === null) return;
      const gen = generation;
      void get().loadNewer(cid).then(() => {
        if (gen !== generation || !get().appActive || get().openId !== cid) return;
        set((s) => ({ conversations: s.conversations.map((c) => (c.id === cid ? { ...c, unread_count: 0 } : c)) }));
        void api.markRead(cid).catch(() => {});
        link.cancelNotification(`chat:${cid}`);
      });
    },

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

    async open(cid) {
      set({ openId: cid, error: null, revoked: null });
      await get().loadNewer(cid);
    },

    close(cid) {
      if (cid === undefined || get().openId === cid) set({ openId: null });
    },

    /** One fetch per conversation at a time; calls made meanwhile cause exactly one more pass. */
    loadNewer(cid) {
      const current = running.get(cid);
      if (current) {
        again.add(cid);
        return current;
      }
      const gen = generation;
      let p!: Promise<void>;
      p = (async () => {
        try {
          do {
            again.delete(cid);
            await fetchNewer(cid, gen);
          } while (again.has(cid) && gen === generation);
        } finally {
          // After a reset a newer pass may own the entry: only clean up our own.
          if (gen === generation && running.get(cid) === p) {
            again.delete(cid);
            running.delete(cid);
          }
        }
      })();
      running.set(cid, p);
      return p;
    },

    async send(cid, text, attachments, clientId) {
      const gen = generation;
      try {
        await api.send(cid, text, attachments, clientId);
      } catch (e) {
        if (gen === generation && isRuleRefusal(e)) refused(cid, e);
        throw e;
      }
      if (gen !== generation) return;
      await get().loadNewer(cid);
    },

    async react(mid, emoji) {
      const gen = generation;
      let reactions: api.Reaction[];
      try {
        reactions = await api.react(mid, emoji);
      } catch (e) {
        if (gen === generation && isRuleRefusal(e)) set({ error: e.message });
        throw e;
      }
      if (gen !== generation) return;
      set((s) => {
        const next: Record<number, Message[]> = {};
        for (const [cid, list] of Object.entries(s.messages)) {
          next[Number(cid)] = list.some((m) => m.id === mid) ? list.map((m) => (m.id === mid ? { ...m, reactions } : m)) : list;
        }
        return { messages: next };
      });
    },

    async onEvent(frame) {
      let f: Frame;
      if (typeof frame === 'string') {
        try { f = JSON.parse(frame); } catch { return; }
      } else {
        f = frame;
      }
      const data = f?.data ?? {};
      const cid = Number(data.conversation_id);
      const openId = get().openId;
      switch (f?.type) {
        case 'resync':
          await Promise.all([get().refresh(), openId !== null ? get().loadNewer(openId) : Promise.resolve()]);
          return;
        case 'message':
          if (refreshTimer) clearTimeout(refreshTimer);
          refreshTimer = setTimeout(() => { refreshTimer = null; void get().refresh(); }, REFRESH_DEBOUNCE_MS);
          if (openId !== null && cid === openId) {
            // A message with a LOWER id than the newest held, not in the list, committed late (PostgreSQL
            // hands out ids before the commit): "newer than the last id" would never fetch it.
            const held = get().messages[cid] ?? [];
            const mid = Number(data.message_id);
            const late = held.length > 0 && Number.isFinite(mid) && mid <= held[held.length - 1].id && !held.some((m) => m.id === mid);
            await get().loadNewer(cid);
            if (late) await reloadOpen(cid);
          }
          return;
        case 'chats': {
          await get().refresh();
          // Removed from the open chat: the list no longer has it, so ask the server (403 -> revoked).
          const now = get().openId;
          if (now !== null && !get().conversations.some((c) => c.id === now)) await get().loadNewer(now);
          return;
        }
        case 'typing': {
          const own = (useSession.getState().current?.user.display_name ?? '').toLowerCase();
          const names = (Array.isArray(data.names) ? data.names : []).filter((n: string) => String(n).toLowerCase() !== own);
          set((s) => ({ typing: { ...s.typing, [cid]: names } }));
          return;
        }
        case 'reactions':
          if (openId !== null && cid === openId) await reloadOpen(cid);
          return;
        case 'notification':
          set((s) => ({ unreadNotifications: s.unreadNotifications + 1 }));
          return;
      }
    },

    reset() {
      generation += 1;
      if (refreshTimer) { clearTimeout(refreshTimer); refreshTimer = null; }
      running.clear();
      again.clear();
      refreshing = null;
      refreshAgain = false;
      clearAvatars();
      set({ ...initial, appActive: get().appActive, messages: {}, typing: {}, conversations: [], online: [] });
    },
  };
});
