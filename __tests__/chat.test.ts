jest.mock('../src/native/link');
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
import * as link from '../src/native/link';
import { useSession } from '../src/store/session';
import { useChat, totalUnread } from '../src/store/chat';
import * as chat from '../src/api/chat';
import type { SavedGame } from '../src/store/games';

const request = link.request as jest.Mock;
const game: SavedGame = {
  name: 'Mesa', system: 'motus', gameId: 'abc123', hosts: ['100.1.1.1'], port: 5460,
  fingerprint: 'AB:CD', host: '100.1.1.1', lastUsed: '',
};
const me = { id: 1, username: 'ana', display_name: 'Ana', role: 'PLAYER', is_admin: false };
const ok = (body: unknown) => ({ status: 200, body: JSON.stringify(body) });
const fail = (status: number, error: string, message: string) => ({ status, body: JSON.stringify({ error, message }) });
const msg = (id: number, text = 't' + id) => ({
  id, sender_id: 2, message_text: text, created_at: '2026-12-04 10:00:00', display_name: 'Bia', attachments: [], reactions: [],
});
const conv = (id: number, unread: number) => ({
  id, type: 'DM', name: null, dm_name: 'Bia', dm_user_id: 2, squad_id: null, created_by: 1,
  last_message_at: '2026-12-04 10:00:00', unread_count: unread, latest_unread_at: null,
});

// A tiny fake server: path -> handler(url) -> HttpResult.
let server: Record<string, (url: string, body: any) => any>;
let serverMsgs: any[];
function route(url: string, body: string | null) {
  const path = url.split('/api/g/abc123/')[1];
  const clean = path.split('?')[0];
  const h = server[clean];
  if (!h) return ok({});
  return h(path, body ? JSON.parse(body) : null);
}
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

beforeEach(() => {
  jest.useFakeTimers();
  request.mockReset();
  useChat.getState().reset();
  useSession.setState({ current: { game, token: 'tok', user: me } });
  serverMsgs = [];
  server = {
    'chat/conversations': () => ok({ conversations: [conv(7, 2), conv(8, 1)] }),
    'chat/meta': () => ok({ reactions: ['👍'], max_attachments: 4, max_attachment_bytes: 8388608, max_text: 4000 }),
    presence: () => ok({ online: [2, 3] }),
    notifications: () => ok({ notifications: [], unread: 3 }),
    'chat/c/7/messages': (path) => {
      const m = /after=(\d+)/.exec(path);
      const after = m ? Number(m[1]) : 0;
      return ok({ messages: serverMsgs.filter((x) => x.id > after) });
    },
    'chat/c/7/read': () => ok({ last_read_message_id: 0 }),
  };
  request.mockImplementation(async (url: string, _fp: string, _m: string, _h: any, body: string | null) => route(url, body));
});
afterEach(() => { jest.useRealTimers(); });

describe('chat api', () => {
  it('sends the bearer token and X-LSH-API 6', async () => {
    await chat.conversations();
    const [url, fp, method, headers] = request.mock.calls[0];
    expect(url).toBe('https://100.1.1.1:5460/api/g/abc123/chat/conversations');
    expect(fp).toBe('AB:CD');
    expect(method).toBe('GET');
    expect(headers['X-LSH-API']).toBe('11');
    expect(headers.Authorization).toBe('Bearer tok');
  });

  it('throws unauthorized without a session', async () => {
    useSession.setState({ current: null });
    await expect(chat.conversations()).rejects.toMatchObject({ code: 'unauthorized' });
  });

  it('maps conversations and builds the right requests', async () => {
    const list = await chat.conversations();
    expect(list.map((c) => c.id)).toEqual([7, 8]);
    await chat.messages(7, 5);
    expect(request.mock.calls[1][0]).toMatch(/chat\/c\/7\/messages\?after=5$/);
    await chat.send(7, 'oi', []);
    const sendCall = request.mock.calls[2];
    expect(sendCall[2]).toBe('POST');
    expect(JSON.parse(sendCall[4])).toEqual({ text: 'oi', attachments: [] });
    expect(sendCall[5]).toBe(300000);
    await chat.attachment(9);
    expect(request.mock.calls[3][5]).toBe(60000);
    await chat.notifications(true);
    expect(request.mock.calls[4][0]).toMatch(/notifications\?unread=1$/);
    await chat.avatars([1, 2], { 1: 3, 2: 0 });
    expect(decodeURIComponent(request.mock.calls[5][0])).toMatch(/avatars\?ids=1,2&known=1:3,2:0$/);
  });

  it('shows the server message for forbidden and invalid, a fixed text for too_large', async () => {
    server['chat/c/7/messages'] = () => fail(403, 'forbidden', 'You are not in this chat.');
    await expect(chat.messages(7)).rejects.toMatchObject({ code: 'forbidden', message: 'You are not in this chat.' });
    server['chat/c/7/messages'] = () => fail(400, 'invalid', 'Write something first.');
    await expect(chat.messages(7)).rejects.toMatchObject({ code: 'invalid', message: 'Write something first.' });
    server['chat/c/7/messages'] = () => fail(413, 'too_large', 'x');
    await expect(chat.messages(7)).rejects.toMatchObject({ code: 'too_large', message: 'That file is too large to send.' });
  });
});

describe('chat store', () => {
  it('refresh loads conversations, meta, presence and the notification count', async () => {
    await useChat.getState().refresh();
    const s = useChat.getState();
    expect(s.conversations.map((c) => c.id)).toEqual([7, 8]);
    expect(s.meta?.max_text).toBe(4000);
    expect(s.online).toEqual([2, 3]);
    expect(s.unreadNotifications).toBe(3);
    expect(totalUnread(s)).toBe(3);
  });

  it('open loads the latest messages sorted', async () => {
    serverMsgs = [msg(3), msg(1), msg(2)];
    await useChat.getState().open(7);
    expect(useChat.getState().openId).toBe(7);
    expect(useChat.getState().messages[7].map((m) => m.id)).toEqual([1, 2, 3]);
  });

  it('a message event for the open chat appends only new ids; a repeat adds nothing', async () => {
    serverMsgs = [msg(1), msg(2)];
    await useChat.getState().open(7);
    serverMsgs.push(msg(3));
    const ev = { id: 5, type: 'message', data: { conversation_id: 7, message_id: 3, sender_id: 2 } };
    await useChat.getState().onEvent(ev);
    await useChat.getState().onEvent(ev);
    expect(useChat.getState().messages[7].map((m) => m.id)).toEqual([1, 2, 3]);
    const afterCalls = request.mock.calls.filter((c) => /after=2$/.test(c[0]));
    expect(afterCalls.length).toBeGreaterThanOrEqual(1);
  });

  it('message events refresh the list once after 300 ms (debounced)', async () => {
    const ev = { id: 5, type: 'message', data: { conversation_id: 8, message_id: 3, sender_id: 2 } };
    useChat.getState().onEvent(ev);
    useChat.getState().onEvent(ev);
    expect(request).not.toHaveBeenCalled();
    jest.advanceTimersByTime(299);
    expect(request).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    await flush();
    expect(request.mock.calls.filter((c) => /chat\/conversations$/.test(c[0]))).toHaveLength(1);
    expect(useChat.getState().conversations).toHaveLength(2);
  });

  it('resync refetches the conversations and the open chat without duplicates', async () => {
    serverMsgs = [msg(1), msg(2)];
    await useChat.getState().open(7);
    serverMsgs.push(msg(3));
    request.mockClear();
    await useChat.getState().onEvent({ type: 'resync', id: 9 });
    await flush();
    expect(request.mock.calls.some((c) => /chat\/conversations$/.test(c[0]))).toBe(true);
    expect(useChat.getState().conversations).toHaveLength(2);
    expect(useChat.getState().messages[7].map((m) => m.id)).toEqual([1, 2, 3]);
    // raw JSON text from the link is accepted as well
    await useChat.getState().onEvent(JSON.stringify({ type: 'resync', id: 10 }));
    await flush();
    expect(useChat.getState().messages[7].map((m) => m.id)).toEqual([1, 2, 3]);
  });

  it('does not double-fetch the same range concurrently; a second call runs once more after', async () => {
    serverMsgs = [msg(1)];
    await useChat.getState().open(7);
    request.mockClear();
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    let n = 0;
    server['chat/c/7/messages'] = (path) => {
      n += 1;
      const after = Number(/after=(\d+)/.exec(path)![1]);
      return ok({ messages: serverMsgs.filter((x) => x.id > after) });
    };
    request.mockImplementation(async (url: string, _f: string, _m: string, _h: any, body: string | null) => {
      if (n === 0 && /messages/.test(url)) await gate;
      return route(url, body);
    });
    const a = useChat.getState().loadNewer(7);
    const b = useChat.getState().loadNewer(7);
    const c = useChat.getState().loadNewer(7);
    await flush();
    expect(request.mock.calls.filter((x) => /messages/.test(x[0]))).toHaveLength(1);
    serverMsgs.push(msg(2));
    release();
    await Promise.all([a, b, c]);
    expect(request.mock.calls.filter((x) => /messages/.test(x[0]))).toHaveLength(2);
    expect(useChat.getState().messages[7].map((m) => m.id)).toEqual([1, 2]);
  });

  it('typing drops the signed-in user name', async () => {
    await useChat.getState().onEvent({ id: 1, type: 'typing', data: { conversation_id: 7, names: ['ana', 'Bia'] } });
    expect(useChat.getState().typing[7]).toEqual(['Bia']);
    await useChat.getState().onEvent({ id: 2, type: 'typing', data: { conversation_id: 7, names: ['ana'] } });
    expect(useChat.getState().typing[7]).toEqual([]);
  });

  it('a 403 on loadNewer clears openId and sets the server message', async () => {
    serverMsgs = [msg(1)];
    await useChat.getState().open(7);
    server['chat/c/7/messages'] = () => fail(403, 'forbidden', 'You left this chat.');
    await useChat.getState().loadNewer(7);
    expect(useChat.getState().openId).toBeNull();
    expect(useChat.getState().error).toBe('You left this chat.');
    expect(useChat.getState().revoked).toBe(7);
  });

  it('open on an already-loaded chat (a screen regaining focus) keeps the list and fetches only newer', async () => {
    serverMsgs = [msg(1), msg(2)];
    await useChat.getState().open(7);
    expect(useChat.getState().messages[7].map((m) => m.id)).toEqual([1, 2]);
    useChat.getState().close(7);
    serverMsgs.push(msg(3));
    request.mockClear();
    const seen: number[][] = [];
    const unsub = useChat.subscribe((st) => { if (st.messages[7]) seen.push(st.messages[7].map((m) => m.id)); });
    await useChat.getState().open(7);
    unsub();
    expect(useChat.getState().openId).toBe(7);
    expect(useChat.getState().messages[7].map((m) => m.id)).toEqual([1, 2, 3]);
    // never emptied meanwhile (no flicker)
    expect(seen.every((ids) => ids.length >= 2)).toBe(true);
    const fetches = request.mock.calls.filter((c) => /chat\/c\/7\/messages/.test(c[0]));
    expect(fetches).toHaveLength(1);
    expect(fetches[0][0]).toMatch(/messages\?after=2$/);
  });

  it('opens made while a fetch runs cause one more pass, not a storm', async () => {
    serverMsgs = [msg(1)];
    await useChat.getState().open(7);
    request.mockClear();
    await Promise.all([useChat.getState().open(7), useChat.getState().open(7), useChat.getState().open(7)]);
    const fetches = request.mock.calls.filter((c) => /chat\/c\/7\/messages/.test(c[0]));
    expect(fetches.length).toBeLessThanOrEqual(2);
    expect(useChat.getState().messages[7].map((m) => m.id)).toEqual([1]);
  });

  it('revoked names only the refused chat and is cleared by open and reset', async () => {
    serverMsgs = [msg(1)];
    expect(useChat.getState().revoked).toBeNull();
    await useChat.getState().open(7);
    server['chat/c/7/messages'] = () => fail(403, 'forbidden', 'You left this chat.');
    // a 403 for a chat that is not the open one closes nothing and revokes nothing
    useChat.setState({ openId: 8 });
    await useChat.getState().loadNewer(7);
    expect(useChat.getState().revoked).toBeNull();
    expect(useChat.getState().openId).toBe(8);
    useChat.setState({ openId: 7 });
    await useChat.getState().loadNewer(7);
    expect(useChat.getState().revoked).toBe(7);
    server['chat/c/8/messages'] = () => ok({ messages: [] });
    await useChat.getState().open(8);
    expect(useChat.getState().revoked).toBeNull();
    useChat.setState({ revoked: 7 });
    useChat.getState().reset();
    expect(useChat.getState().revoked).toBeNull();
  });

  it('a 400 revokes nothing', async () => {
    serverMsgs = [msg(1)];
    await useChat.getState().open(7);
    server['chat/c/7/messages'] = () => fail(400, 'invalid', 'Bad range.');
    await useChat.getState().loadNewer(7);
    expect(useChat.getState().revoked).toBeNull();
  });

  it('a 400 on loadNewer closes nothing', async () => {
    serverMsgs = [msg(1)];
    await useChat.getState().open(7);
    server['chat/c/7/messages'] = () => fail(400, 'invalid', 'Bad range.');
    await useChat.getState().loadNewer(7);
    expect(useChat.getState().openId).toBe(7);
  });

  it('a 400 on send keeps the chat open, sets the error and rejects', async () => {
    serverMsgs = [msg(1)];
    await useChat.getState().open(7);
    server['chat/c/7/messages'] = (_p, body) => body ? fail(400, 'invalid', 'Too many files.') : ok({ messages: [] });
    await expect(useChat.getState().send(7, 'x', [])).rejects.toMatchObject({ code: 'invalid' });
    expect(useChat.getState().openId).toBe(7);
    expect(useChat.getState().error).toBe('Too many files.');
  });

  it('send posts and then loads the new messages', async () => {
    serverMsgs = [msg(1)];
    await useChat.getState().open(7);
    server['chat/c/7/messages'] = (path, body) => {
      if (body) { serverMsgs.push(msg(2, body.text)); return ok({ id: 2 }); }
      const after = Number(/after=(\d+)/.exec(path)?.[1] ?? 0);
      return ok({ messages: serverMsgs.filter((x) => x.id > after) });
    };
    await useChat.getState().send(7, 'oi', []);
    expect(useChat.getState().messages[7].map((m) => m.message_text)).toEqual(['t1', 'oi']);
  });

  it('a message with a lower id than the newest held, committed late, is merged from the latest page', async () => {
    serverMsgs = [msg(1), msg(5)];
    await useChat.getState().open(7);
    expect(useChat.getState().messages[7].map((m) => m.id)).toEqual([1, 5]);
    serverMsgs.push(msg(3));           // (PostgreSQL: id 3 commits after id 5)
    await useChat.getState().onEvent({ id: 6, type: 'message', data: { conversation_id: 7, message_id: 3, sender_id: 2 } });
    expect(useChat.getState().messages[7].map((m) => m.id)).toEqual([1, 3, 5]);
    request.mockClear();
    await useChat.getState().onEvent({ id: 7, type: 'message', data: { conversation_id: 7, message_id: 3, sender_id: 2 } });
    expect(request.mock.calls.filter((c) => /messages\?(?!after)/.test(c[0]) || /messages$/.test(c[0]))).toHaveLength(0);
  });

  it('a retried send carries the same client_id; the next message gets a new one', async () => {
    const { draftId, draftSignature } = require('../src/chat/clientId');
    serverMsgs = [msg(1)];
    await useChat.getState().open(7);
    const ids: string[] = [];
    let fails = true;
    server['chat/c/7/messages'] = (path, body) => {
      if (body) {
        ids.push(body.client_id);
        if (fails) return fail(500, 'internal', 'Something went wrong on the PC.');
        serverMsgs.push(msg(2, body.text));
        return ok({ id: 2 });
      }
      const after = Number(/after=(\d+)/.exec(path)?.[1] ?? 0);
      return ok({ messages: serverMsgs.filter((x) => x.id > after) });
    };
    let draft = null;
    const sig = draftSignature('oi', []);
    draft = draftId(draft, sig);
    await expect(useChat.getState().send(7, 'oi', [], draft.id)).rejects.toBeDefined();
    draft = draftId(draft, sig);                          // retry: same content
    fails = false;
    await useChat.getState().send(7, 'oi', [], draft.id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
    expect(ids[0].length).toBeLessThanOrEqual(64);
    draft = null;                                          // sent: the composer forgets it
    const next = draftId(draft, draftSignature('outra', []));
    expect(next.id).not.toBe(ids[0]);
    expect(draftId(next, draftSignature('outra editada', [])).id).not.toBe(next.id);   // edited: a different message
  });

  it('reactions reload the open chat; the toggle result updates one message', async () => {
    serverMsgs = [msg(1)];
    await useChat.getState().open(7);
    serverMsgs = [{ ...msg(1), reactions: [{ emoji: '👍', count: 1, mine: false, names: ['Bia'] }] }];
    await useChat.getState().onEvent({ id: 3, type: 'reactions', data: { conversation_id: 7 } });
    await flush();
    expect(useChat.getState().messages[7][0].reactions[0].count).toBe(1);
    server['chat/messages/1/reactions'] = () => ok({ reactions: [{ emoji: '👍', count: 2, mine: true, names: ['Ana', 'Bia'] }] });
    await useChat.getState().react(1, '👍');
    expect(useChat.getState().messages[7][0].reactions[0].mine).toBe(true);
  });

  it('a notification event bumps the unread count', async () => {
    await useChat.getState().onEvent({ id: 4, type: 'notification', data: { id: 1, category: 'MESSAGE', title: 'Bia', body: 'oi', actor_id: 2, conversation_id: 7 } });
    await useChat.getState().onEvent({ id: 5, type: 'notification', data: { id: 2, category: 'MESSAGE', title: 'Bia', body: 'oi', actor_id: 2, conversation_id: 7 } });
    expect(useChat.getState().unreadNotifications).toBe(2);
  });

  it('reset clears everything and cancels the pending refresh', async () => {
    serverMsgs = [msg(1)];
    await useChat.getState().open(7);
    useChat.getState().onEvent({ id: 5, type: 'message', data: { conversation_id: 8, message_id: 3, sender_id: 2 } });
    useChat.getState().reset();
    request.mockClear();
    jest.advanceTimersByTime(1000);
    await flush();
    expect(request).not.toHaveBeenCalled();
    const s = useChat.getState();
    expect(s.openId).toBeNull();
    expect(s.messages).toEqual({});
    expect(s.conversations).toEqual([]);
  });

  it('a 400 on react keeps the chat open and rejects', async () => {
    serverMsgs = [msg(1)];
    await useChat.getState().open(7);
    server['chat/messages/1/reactions'] = () => fail(400, 'invalid', 'No such reaction.');
    await expect(useChat.getState().react(1, 'x')).rejects.toMatchObject({ code: 'invalid' });
    expect(useChat.getState().openId).toBe(7);
    expect(useChat.getState().error).toBe('No such reaction.');
  });

  it('a late answer for the old session is dropped after reset', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    serverMsgs = [msg(1)];
    request.mockImplementation(async (url: string, _f: string, _m: string, _h: any, body: string | null) => {
      if (/messages/.test(url)) await gate;
      return route(url, body);
    });
    const p = useChat.getState().open(7);
    await flush();
    useChat.getState().reset();
    release();
    await p;
    expect(useChat.getState().messages).toEqual({});
    expect(useChat.getState().openId).toBeNull();
  });

  it('an old pass finishing after reset does not break the new pass guard', async () => {
    let releaseOld!: () => void;
    const gateOld = new Promise<void>((r) => { releaseOld = r; });
    let releaseNew!: () => void;
    const gateNew = new Promise<void>((r) => { releaseNew = r; });
    let calls = 0;
    serverMsgs = [msg(1)];
    request.mockImplementation(async (url: string, _f: string, _m: string, _h: any, body: string | null) => {
      if (/messages/.test(url)) {
        calls += 1;
        if (calls === 1) await gateOld; else if (calls === 2) await gateNew;
      }
      return route(url, body);
    });
    const oldP = useChat.getState().loadNewer(7);
    await flush();
    useChat.getState().reset();
    useSession.setState({ current: { game, token: 'tok', user: me } });
    const newP = useChat.getState().loadNewer(7);
    await flush();
    releaseOld();
    await oldP;
    // the new pass is still running: a further call must coalesce into it, not start a third fetch
    const third = useChat.getState().loadNewer(7);
    await flush();
    expect(calls).toBe(2);
    releaseNew();
    await Promise.all([newP, third]);
    expect(calls).toBe(3); // one "once more" pass, not dropped
  });

  it('totalUnread sums unread_count', () => {
    useChat.setState({ conversations: [conv(1, 2), conv(2, 0), conv(3, 5)] });
    expect(totalUnread(useChat.getState())).toBe(7);
  });
});

describe('chat fix wave', () => {
  const paged = () => {
    server['chat/c/7/messages'] = (path) => {
      const m = /after=(\d+)/.exec(path);
      const after = m ? Number(m[1]) : 0;
      const rows = serverMsgs.filter((x) => x.id > after);
      return ok({ messages: m ? rows.slice(0, 100) : rows.slice(-100) });
    };
  };

  it('pages through more than 100 new messages, in order, without duplicates', async () => {
    paged();
    serverMsgs = [msg(1), msg(2)];
    await useChat.getState().open(7);
    for (let i = 3; i <= 105; i++) serverMsgs.push(msg(i)); // 103 new
    await useChat.getState().loadNewer(7);
    expect(useChat.getState().messages[7].map((m) => m.id)).toEqual(Array.from({ length: 105 }, (_, i) => i + 1));
  });

  it('falls back to the latest page when the page cap is hit', async () => {
    serverMsgs = [msg(1)];
    await useChat.getState().open(7);
    let calls = 0;
    server['chat/c/7/messages'] = (path) => {
      calls++;
      const m = /after=(\d+)/.exec(path);
      if (!m) return ok({ messages: [msg(5001), msg(5002)] });
      const after = Number(m[1]);
      return ok({ messages: Array.from({ length: 100 }, (_, i) => msg(after + i + 1)) });
    };
    await useChat.getState().loadNewer(7);
    expect(calls).toBe(21);
    expect(useChat.getState().messages[7].map((m) => m.id)).toEqual([5001, 5002]);
  });

  it('a chats event that removes the open chat runs the 403 path at once', async () => {
    serverMsgs = [msg(1)];
    await useChat.getState().open(7);
    server['chat/conversations'] = () => ok({ conversations: [conv(8, 1)] });
    server['chat/c/7/messages'] = () => fail(403, 'forbidden', 'You are not in this chat');
    await useChat.getState().onEvent({ type: 'chats' });
    expect(useChat.getState().openId).toBeNull();
    expect(useChat.getState().revoked).toBe(7);
    expect(useChat.getState().error).toBe('You are not in this chat');
  });

  it('an older refresh answer cannot overwrite a newer one', async () => {
    const resolvers: ((v: any) => void)[] = [];
    server['chat/conversations'] = () => new Promise((r) => resolvers.push(r)) as any;
    request.mockImplementation(async (url: string, _fp: string, _m: string, _h: any, body: string | null) => route(url, body));
    const first = useChat.getState().refresh();
    await flush();
    const second = useChat.getState().refresh();
    await flush();
    expect(resolvers).toHaveLength(1); // one in flight
    resolvers[0](ok({ conversations: [conv(7, 5)] }));
    await flush();
    await flush();
    expect(resolvers).toHaveLength(2); // exactly one more pass
    resolvers[1](ok({ conversations: [conv(7, 0), conv(8, 0)] }));
    await Promise.all([first, second]);
    expect(useChat.getState().conversations.map((c) => c.id)).toEqual([7, 8]);
  });

  it('reset clears the avatar cache and the asked set', async () => {
    jest.resetModules();
    // hooks without a renderer: effects run at once
    jest.doMock('react', () => ({ useState: () => [0, () => {}], useEffect: (fn: () => void) => { fn(); } }));
    const av = require('../src/chat/avatars');
    const apiMod = require('../src/api/chat');
    const spy = jest.spyOn(apiMod, 'avatars').mockResolvedValue({ 2: { version: 1, image_b64: 'x' } });
    av.useAvatars([2]);
    await flush();
    expect(av.avatarOf(2)).toBeDefined();
    require('../src/store/chat').useChat.getState().reset();
    expect(av.avatarOf(2)).toBeUndefined();
    av.useAvatars([2]);
    await flush();
    expect(spy).toHaveBeenCalledTimes(2); // asked was cleared, so it asks again
    jest.dontMock('react');
  });
});

describe('session wiring', () => {
  it('routes link event frames of the current game to the chat store', async () => {
    serverMsgs = [msg(1)];
    await useChat.getState().open(7);
    (link as any).emit({ key: 'abc123', kind: 'event', data: JSON.stringify({ id: 4, type: 'notification', data: {} }) });
    expect(useChat.getState().unreadNotifications).toBe(1);
    (link as any).emit({ key: 'other', kind: 'event', data: JSON.stringify({ id: 5, type: 'notification', data: {} }) });
    expect(useChat.getState().unreadNotifications).toBe(1);
  });

  it('signing out resets the chat store', async () => {
    useChat.setState({ unreadNotifications: 4, conversations: [conv(1, 1)] });
    await useSession.getState().signOut();
    expect(useChat.getState().unreadNotifications).toBe(0);
    expect(useChat.getState().conversations).toEqual([]);
  });
});

describe('close', () => {
  it('closes only the conversation it names (a replaced chat closing late keeps the new one open)', () => {
    useChat.setState({ openId: 13 });
    useChat.getState().close(12);
    expect(useChat.getState().openId).toBe(13);
    useChat.getState().close(13);
    expect(useChat.getState().openId).toBeNull();
    expect(useChat.getState().revoked).toBeNull(); // (closing is never a refusal)
    useChat.setState({ openId: 13 });
    useChat.getState().close();
    expect(useChat.getState().openId).toBeNull();
  });

  describe('read only when seen', () => {
    const msgCalls = () => request.mock.calls.filter((c) => /chat\/c\/7\/messages/.test(c[0]));
    const readCalls = () => request.mock.calls.filter((c) => /chat\/c\/7\/read/.test(c[0]));
    afterEach(() => useChat.getState().setAppActive(true));

    it('builds the mark query', () => {
      expect(chat.messagesQuery()).toBe('');
      expect(chat.messagesQuery(5)).toBe('?after=5');
      expect(chat.messagesQuery(5, false)).toBe('?after=5&mark=0');
      expect(chat.messagesQuery(undefined, false)).toBe('?mark=0');
    });

    it('while inactive a message event fetches with mark=0, no read, unread kept', async () => {
      serverMsgs = [msg(1)];
      await useChat.getState().refresh();
      await useChat.getState().open(7);
      expect(useChat.getState().conversations.find((c) => c.id === 7)?.unread_count).toBe(0);
      useChat.setState({ conversations: [conv(7, 2)] });
      useChat.getState().setAppActive(false);
      request.mockClear();
      serverMsgs.push(msg(2));
      await useChat.getState().onEvent({ type: 'message', data: { conversation_id: 7 } });
      const f = msgCalls();
      expect(f).toHaveLength(1);
      expect(f[0][0]).toMatch(/messages\?after=1&mark=0$/);
      expect(readCalls()).toHaveLength(0);
      expect(link.cancelNotification).not.toHaveBeenCalled();
      expect(useChat.getState().messages[7].map((m) => m.id)).toEqual([1, 2]);
      expect(useChat.getState().conversations.find((c) => c.id === 7)?.unread_count).toBe(2);
    });

    it('becoming active loads marking once, marks read and cancels the notification', async () => {
      serverMsgs = [msg(1)];
      await useChat.getState().open(7);
      useChat.getState().setAppActive(false);
      serverMsgs.push(msg(2));
      await useChat.getState().onEvent({ type: 'message', data: { conversation_id: 7 } });
      request.mockClear();
      (link.cancelNotification as jest.Mock).mockClear();
      useChat.getState().setAppActive(true);
      await flush();
      const f = msgCalls();
      expect(f).toHaveLength(1);
      expect(f[0][0]).toMatch(/messages\?after=2$/);
      expect(readCalls()).toHaveLength(1);
      expect(link.cancelNotification).toHaveBeenCalledWith('chat:7');
    });

    it('becoming active with no chat open does nothing', async () => {
      useChat.getState().setAppActive(false);
      request.mockClear();
      useChat.getState().setAppActive(true);
      await flush();
      expect(request).not.toHaveBeenCalled();
    });

    it('while active nothing changes: marking fetch, unread zeroed', async () => {
      serverMsgs = [msg(1)];
      await useChat.getState().refresh();
      request.mockClear();
      await useChat.getState().open(7);
      expect(msgCalls()[0][0]).not.toMatch(/mark=0/);
      expect(useChat.getState().conversations.find((c) => c.id === 7)?.unread_count).toBe(0);
    });
  });
});
