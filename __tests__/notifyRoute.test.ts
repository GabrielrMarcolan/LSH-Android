import { resumableTab, routeFor, gameFor, navMode, shouldBanner, isUnread, openRoute, opensChat } from '../src/notify/route';
import { rememberRoute, takePendingFor, hasPendingRoute, pendingGame, clearPendingRoute, gameToResume, openAfterSignIn, toGamesList } from '../src/notify/pending';
import type { SavedGame } from '../src/store/games';

describe('routeFor', () => {
  it('maps the lsh:// links of notifications to app routes', () => {
    expect(routeFor('lsh://chat/12')).toBe('/chat/12');
    expect(routeFor('lsh://chat')).toBe('/chat');
    expect(routeFor('lsh://notifications')).toBe('/notifications');
    expect(routeFor('lsh://ficha')).toBe('/ficha');
    expect(routeFor('lsh://ficha?game=abc')).toBe('/ficha');
    expect(routeFor('lsh://batalha')).toBe('/batalha');
    expect(routeFor('lsh://batalha?game=abc')).toBe('/batalha');
  });
  it('ignores the query (the game) for the route', () => {
    expect(routeFor('lsh://chat/12?game=abc')).toBe('/chat/12');
    expect(routeFor('lsh://chat?game=abc')).toBe('/chat');
    expect(routeFor('lsh://notifications?game=a%20b')).toBe('/notifications');
    expect(routeFor('lsh://chat/12?')).toBe('/chat/12');
  });
  it('keeps tab=requests for a GM battle link, and only there', () => {
    expect(routeFor('lsh://gm/battle/5')).toBe('/gm/battle/5');
    expect(routeFor('lsh://gm/battle/5?tab=requests')).toBe('/gm/battle/5?tab=requests');
    expect(routeFor('lsh://gm/battle/5?tab=requests&game=abc')).toBe('/gm/battle/5?tab=requests');
    expect(routeFor('lsh://gm/battle/5?game=abc&tab=requests')).toBe('/gm/battle/5?tab=requests');
    expect(routeFor('lsh://gm/battle/5?game=abc')).toBe('/gm/battle/5');
    expect(routeFor('lsh://gm/battle/5?tab=other')).toBe('/gm/battle/5');
    expect(routeFor('lsh://chat/12?tab=requests')).toBe('/chat/12');
    expect(gameFor('lsh://gm/battle/5?tab=requests&game=abc')).toBe('abc');
  });
  it('a route with a query pushes, or replaces the same screen', () => {
    expect(navMode('/gm/battle/5?tab=requests', null, '/chat')).toBe('push');
    expect(navMode('/gm/battle/5?tab=requests', null, '/gm/battle/5')).toBe('replace');
    expect(navMode('/gm/battle/5?tab=requests', null, '/gm/battle/5?tab=requests')).toBe('none');
  });
  it('returns null for anything else', () => {
    expect(routeFor('')).toBeNull();
    expect(routeFor('lsh://ficha/3')).toBeNull();
    expect(routeFor('lsh://chat/abc')).toBeNull();
    expect(routeFor('lsh://chat/12/x')).toBeNull();
    expect(routeFor('lsh://mapa')).toBeNull();
    expect(routeFor('https://example.com/chat/12')).toBeNull();
    expect(routeFor('/chat/12')).toBeNull();
    expect(routeFor(undefined as unknown as string)).toBeNull();
    expect(routeFor(12 as unknown as string)).toBeNull();
  });
});

describe('gameFor', () => {
  it('returns the game of the link, decoded', () => {
    expect(gameFor('lsh://chat/12?game=abc123')).toBe('abc123');
    expect(gameFor('lsh://chat?x=1&game=a%2Fb%20c')).toBe('a/b c');
    expect(gameFor('lsh://notifications?game=g1&x=2')).toBe('g1');
  });
  it('is null without one, for an empty one, or for a link that is not ours', () => {
    expect(gameFor('lsh://chat/12')).toBeNull();
    expect(gameFor('lsh://chat/12?game=')).toBeNull();
    expect(gameFor('lsh://chat/12?gamex=1')).toBeNull();
    expect(gameFor('https://x/chat/12?game=abc')).toBeNull();
    expect(gameFor('lsh://chat/12?game=%E0%A4%A')).toBeNull();
    expect(gameFor(undefined as unknown as string)).toBeNull();
  });
});

describe('navMode', () => {
  it('replaces the open conversation instead of stacking a second one', () => {
    expect(navMode('/chat/13', 12, '/chat/12')).toBe('replace');
    expect(navMode('/chat/13', null, '/chat')).toBe('push');
    expect(navMode('/chat/13', null, '/notifications')).toBe('push');
  });
  it('stacks a conversation over the notifications screen even while one is open under it', () => {
    // [tabs, chat 12, notifications]: replacing would leave two chats stacked
    expect(navMode('/chat/13', 12, '/notifications')).toBe('push');
    expect(navMode('/chat/13', 12, '/chat')).toBe('push');
    expect(navMode('/chat/13', 12, '/mais')).toBe('push');
    expect(navMode('/chat/13', 12, '/chat/12')).toBe('replace');
  });
  it('does nothing when already there', () => {
    expect(navMode('/notifications', null, '/notifications')).toBe('none');
    expect(navMode('/chat/12', 12, '/chat/12')).toBe('none');
  });
  it('selects the FICHA tab like the CHAT tab', () => {
    expect(navMode('/ficha', null, '/chat')).toBe('navigate');
    expect(navMode('/ficha', 12, '/chat/12')).toBe('navigate');
    expect(navMode('/ficha', null, '/ficha')).toBe('none');
  });
  it('resumes the CHAT and FICHA tabs only', () => {
    expect(resumableTab('/chat')).toBe('/chat');
    expect(resumableTab('/ficha')).toBe('/ficha');
    expect(resumableTab('/batalha')).toBe('/batalha');
    expect(resumableTab('/mais')).toBeNull();
    expect(resumableTab('/chat/12')).toBeNull();
    expect(resumableTab('/ficha/3')).toBeNull();
    expect(resumableTab('/')).toBeNull();
  });
  it('selects the CHAT tab and pushes the notifications screen', () => {
    expect(navMode('/chat', 12, '/chat/12')).toBe('navigate');
    expect(navMode('/notifications', 12, '/chat/12')).toBe('push');
  });
});

describe('shouldBanner', () => {
  it('skips the chat being read', () => {
    expect(shouldBanner({ title: 'Bia', tag: 'chat:12' }, 12)).toBe(false);
  });
  it('shows other chats, other notices, and notices without a tag', () => {
    expect(shouldBanner({ title: 'Bia', tag: 'chat:13' }, 12)).toBe(true);
    expect(shouldBanner({ title: 'Bia', tag: 'chat:12' }, null)).toBe(true);
    expect(shouldBanner({ title: 'Bia', tag: 'chat' }, 12)).toBe(true);
    expect(shouldBanner({ title: 'Promoted', tag: 'note:5' }, 12)).toBe(true);
    expect(shouldBanner({ title: 'GM', body: 'Test' }, 12)).toBe(true);
    expect(shouldBanner({ title: 'GM', body: 'Test' }, null)).toBe(true);
  });
});

describe('isUnread', () => {
  it('is unread while read_at is empty', () => {
    expect(isUnread({ read_at: null })).toBe(true);
    expect(isUnread({})).toBe(true);
    expect(isUnread({ read_at: '2026-12-04 10:00:00' })).toBe(false);
  });
});

describe('pending route', () => {
  afterEach(() => clearPendingRoute());
  it('is taken once, for its game', () => {
    expect(takePendingFor('g1')).toBeNull();
    rememberRoute('/chat/12', 'g1');
    expect(hasPendingRoute()).toBe(true);
    expect(pendingGame()).toBe('g1');
    expect(takePendingFor('g1')).toBe('/chat/12');
    expect(hasPendingRoute()).toBe(false);
    expect(takePendingFor('g1')).toBeNull();
  });
  it('is dropped, never opened, under another game', () => {
    rememberRoute('/chat/12', 'g1');
    expect(takePendingFor('g2')).toBeNull();
    expect(hasPendingRoute()).toBe(false);
  });
  it('without a game, opens under whichever game is restored', () => {
    rememberRoute('/chat');
    expect(pendingGame()).toBeNull();
    expect(takePendingFor('g2')).toBe('/chat');
  });
  it('keeps the newest wish, and can be cleared', () => {
    rememberRoute('/chat/12', 'g1');
    rememberRoute('/notifications', 'g1');
    expect(takePendingFor('g1')).toBe('/notifications');
    rememberRoute('/chat/12', 'g1');
    clearPendingRoute();
    expect(hasPendingRoute()).toBe(false);
  });
});

describe('gameToResume', () => {
  const g = (gameId: string, lastUsed: string): SavedGame => ({
    name: gameId, system: 'motus', gameId, hosts: ['h'], port: 1, fingerprint: 'F', host: 'h', lastUsed,
  });
  it('picks the game used last', () => {
    expect(gameToResume([g('a', '2026-12-01T10:00:00Z'), g('b', '2026-12-03T10:00:00Z'), g('c', '')])?.gameId).toBe('b');
  });
  it('picks the game the link names when it is saved', () => {
    const games = [g('a', '2026-12-01T10:00:00Z'), g('b', '2026-12-03T10:00:00Z')];
    expect(gameToResume(games, 'a')?.gameId).toBe('a');
    expect(gameToResume(games, 'zzz')?.gameId).toBe('b');
    expect(gameToResume(games, null)?.gameId).toBe('b');
  });
  it('falls back to a game never used, and to null without games', () => {
    expect(gameToResume([g('a', ''), g('b', 'nope')])?.gameId).toBe('a');
    expect(gameToResume([])).toBeNull();
  });
});

describe('openRoute', () => {
  it('follows navMode', () => {
    const r = { push: jest.fn(), replace: jest.fn(), navigate: jest.fn() };
    openRoute(r, '/chat');
    expect(r.navigate).toHaveBeenCalledWith('/chat');
    openRoute(r, '/chat/12');
    openRoute(r, '/notifications');
    expect(r.push.mock.calls).toEqual([['/chat/12'], ['/notifications']]);
    openRoute(r, '/chat/13', 12, '/chat/12');
    expect(r.replace).toHaveBeenCalledWith('/chat/13');
    openRoute(r, '/notifications', null, '/notifications');
    expect(r.push).toHaveBeenCalledTimes(2);
  });
});

describe('opensChat', () => {
  it('is true for MESSAGE and SQUAD notifications only', () => {
    expect(opensChat('MESSAGE')).toBe(true);
    expect(opensChat('SQUAD')).toBe(true);
    expect(opensChat('PROMOTION')).toBe(false);
    expect(opensChat('')).toBe(false);
  });
});

describe('openAfterSignIn', () => {
  const nav = () => ({ push: jest.fn(), replace: jest.fn(), navigate: jest.fn() });
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => { jest.useRealTimers(); clearPendingRoute(); });
  it('opens the CHAT tab, then the remembered route of this game', () => {
    const r = nav();
    rememberRoute('/chat/12', 'g1');
    openAfterSignIn(r, 'g1');
    expect(r.replace).toHaveBeenCalledWith('/(tabs)/chat');
    expect(r.push).not.toHaveBeenCalled();
    jest.runAllTimers();
    expect(r.push).toHaveBeenCalledWith('/chat/12');
    expect(hasPendingRoute()).toBe(false);
  });
  it("never opens another game's chat, and /chat is the tab itself", () => {
    const r = nav();
    rememberRoute('/chat/12', 'g1');
    openAfterSignIn(r, 'g2');
    rememberRoute('/chat', 'g2');
    openAfterSignIn(r, 'g2');
    openAfterSignIn(r, 'g2');
    jest.runAllTimers();
    expect(r.replace).toHaveBeenCalledTimes(3);
    expect(r.push).not.toHaveBeenCalled();
    expect(r.navigate).not.toHaveBeenCalled();
  });
});

describe('toGamesList', () => {
  it('drops what is stacked, then shows the games list', () => {
    const r = { push: jest.fn(), replace: jest.fn(), navigate: jest.fn(), canDismiss: jest.fn(() => true), dismissAll: jest.fn() };
    toGamesList(r);
    expect(r.dismissAll).toHaveBeenCalled();
    expect(r.replace).toHaveBeenCalledWith('/');
    r.canDismiss.mockReturnValue(false);
    toGamesList(r);
    expect(r.dismissAll).toHaveBeenCalledTimes(1);
    expect(r.replace).toHaveBeenCalledTimes(2);
  });
});
