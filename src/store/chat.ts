// Chat state, kept fresh by the live events of the phone service. The server decides everything;
// this only mirrors what it says. A 403/400 on the open chat closes it and shows the server's text.
import { create } from 'zustand';
import * as api from '../api/chat';
import type { ChatMeta, Conversation, Message, OutgoingAttachment } from '../api/chat';
import type { LshError } from '../api/client';
import { useSession } from './session';

const REFRESH_DEBOUNCE_MS = 300;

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
  refresh(): Promise<void>;
  open(cid: number): Promise<void>;
  /** `cid`: close only if that conversation is the open one (a replaced screen closes late). */
  close(cid?: number): void;
  loadNewer(cid: number): Promise<void>;
  send(cid: number, text: string, attachments: OutgoingAttachment[]): Promise<void>;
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

export const useChat = create<ChatState>((set, get) => {
  /** 403: the chat is no longer ours to read: say why and let the screen go back. 400: only say why. */
  function refused(cid: number, e: LshError): void {
    set(e.code === 'forbidden' && get().openId === cid ? { error: e.message, openId: null, revoked: cid } : { error: e.message });
  }

  async function fetchNewer(cid: number, gen: number): Promise<void> {
    const have = get().messages[cid];
    const after = have && have.length ? have[have.length - 1].id : undefined;
    try {
      const incoming = await api.messages(cid, after);
      if (gen !== generation) return;
      set((s) => ({
        messages: { ...s.messages, [cid]: merge(s.messages[cid], incoming) },
        // the server marked the chat read
        conversations: s.conversations.map((c) => (c.id === cid && s.openId === cid ? { ...c, unread_count: 0 } : c)),
      }));
    } catch (e) {
      if (gen !== generation) return;
      if (isRuleRefusal(e)) refused(cid, e);
      // other failures (network): keep what we have; the next event or resync retries
    }
  }

  async function reloadOpen(cid: number): Promise<void> {
    const gen = generation;
    try {
      const latest = await api.messages(cid);
      if (gen !== generation) return;
      set((s) => ({ messages: { ...s.messages, [cid]: merge(s.messages[cid], latest) } }));
    } catch (e) {
      if (gen === generation && isRuleRefusal(e)) refused(cid, e);
    }
  }

  return {
    ...initial,

    async refresh() {
      const gen = generation;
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

    async send(cid, text, attachments) {
      const gen = generation;
      try {
        await api.send(cid, text, attachments);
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
          if (openId !== null && cid === openId) await get().loadNewer(cid);
          return;
        case 'chats':
          await get().refresh();
          return;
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
      set({ ...initial, messages: {}, typing: {}, conversations: [], online: [] });
    },
  };
});
