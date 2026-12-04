import { routeFor, shouldBanner, isUnread, openRoute, opensChat } from '../src/notify/route';
import { rememberRoute, takePendingRoute, hasPendingRoute, gameToResume } from '../src/notify/pending';
import type { SavedGame } from '../src/store/games';

describe('routeFor', () => {
  it('maps the lsh:// links of notifications to app routes', () => {
    expect(routeFor('lsh://chat/12')).toBe('/chat/12');
    expect(routeFor('lsh://chat')).toBe('/chat');
    expect(routeFor('lsh://notifications')).toBe('/notifications');
  });
  it('returns null for anything else', () => {
    expect(routeFor('')).toBeNull();
    expect(routeFor('lsh://chat/abc')).toBeNull();
    expect(routeFor('lsh://chat/12/x')).toBeNull();
    expect(routeFor('lsh://mapa')).toBeNull();
    expect(routeFor('https://example.com/chat/12')).toBeNull();
    expect(routeFor('/chat/12')).toBeNull();
    expect(routeFor(undefined as unknown as string)).toBeNull();
    expect(routeFor(12 as unknown as string)).toBeNull();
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
  it('is taken once', () => {
    expect(takePendingRoute()).toBeNull();
    rememberRoute('/chat/12');
    expect(hasPendingRoute()).toBe(true);
    expect(takePendingRoute()).toBe('/chat/12');
    expect(hasPendingRoute()).toBe(false);
    expect(takePendingRoute()).toBeNull();
  });
  it('keeps the newest wish', () => {
    rememberRoute('/chat/12');
    rememberRoute('/notifications');
    expect(takePendingRoute()).toBe('/notifications');
  });
});

describe('gameToResume', () => {
  const g = (gameId: string, lastUsed: string): SavedGame => ({
    name: gameId, system: 'motus', gameId, hosts: ['h'], port: 1, fingerprint: 'F', host: 'h', lastUsed,
  });
  it('picks the game used last', () => {
    expect(gameToResume([g('a', '2026-12-01T10:00:00Z'), g('b', '2026-12-03T10:00:00Z'), g('c', '')])?.gameId).toBe('b');
  });
  it('falls back to a game never used, and to null without games', () => {
    expect(gameToResume([g('a', ''), g('b', 'nope')])?.gameId).toBe('a');
    expect(gameToResume([])).toBeNull();
  });
});

describe('openRoute', () => {
  it('selects the CHAT tab, pushes the other screens', () => {
    const r = { push: jest.fn(), navigate: jest.fn() };
    openRoute(r, '/chat');
    expect(r.navigate).toHaveBeenCalledWith('/chat');
    openRoute(r, '/chat/12');
    openRoute(r, '/notifications');
    expect(r.push.mock.calls).toEqual([['/chat/12'], ['/notifications']]);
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
