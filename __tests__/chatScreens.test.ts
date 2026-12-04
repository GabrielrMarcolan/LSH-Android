import { conversationTitle, formatTime, typingLine, sortConversations, filterConversations, initials } from '../src/chat/format';
import type { Conversation } from '../src/api/chat';

const c = (o: Partial<Conversation>): Conversation => ({
  id: 1, type: 'DM', name: null, dm_name: null, dm_user_id: null, squad_id: null, created_by: null,
  last_message_at: null, unread_count: 0, latest_unread_at: null, ...o,
});

describe('conversationTitle', () => {
  it('uses name for GROUP/SQUAD, dm_name for DM, CHAT as fallback', () => {
    expect(conversationTitle(c({ type: 'GROUP', name: 'Team' }))).toBe('Team');
    expect(conversationTitle(c({ type: 'SQUAD', name: 'Alpha' }))).toBe('Alpha');
    expect(conversationTitle(c({ type: 'DM', dm_name: 'Bia', name: 'x' }))).toBe('Bia');
    expect(conversationTitle(c({ type: 'DM' }))).toBe('CHAT');
    expect(conversationTitle(c({ type: 'GROUP' }))).toBe('CHAT');
  });
});

describe('typingLine', () => {
  it('formats one, two and many', () => {
    expect(typingLine([])).toBe('');
    expect(typingLine(['Ana'])).toBe('Ana is typing…');
    expect(typingLine(['Ana', 'Bia'])).toBe('Ana and Bia are typing…');
    expect(typingLine(['A', 'B', 'C'])).toBe('3 people are typing…');
  });
});

describe('formatTime', () => {
  const now = new Date(2026, 11, 4, 15, 0, 0);
  it('shows HH:MM today and DD/MM HH:MM otherwise (local time)', () => {
    expect(formatTime('2026-12-04T09:05:00', now)).toBe('09:05');
    expect(formatTime('2026-12-04 09:05:00', now)).toBe('09:05');
    expect(formatTime('2026-11-13T09:00:00', now)).toBe('13/11 09:00');
  });
  it('converts a UTC timestamp to local time', () => {
    const d = new Date(Date.UTC(2026, 10, 13, 12, 0, 0));
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    expect(formatTime('2026-11-13T12:00:00Z', now)).toBe(`${dd}/${mo} ${hh}:${mm}`);
  });
  it('treats a numeric UTC offset as an absolute instant shown in local time', () => {
    const d = new Date(Date.UTC(2026, 10, 13, 4, 23, 45)); // 2026-11-13T01:23:45-03:00
    const expected = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    expect(formatTime('2026-11-13T01:23:45-03:00', now)).toBe(expected);
    expect(formatTime('2026-11-13T09:23:45+05:00', now)).toBe(expected);
  });
  it('returns the text itself when it is not a date, empty for nothing', () => {
    expect(formatTime('nope', now)).toBe('nope');
    expect(formatTime(null, now)).toBe('');
  });
});

describe('list helpers', () => {
  it('sorts by last_message_at desc then id desc', () => {
    const list = [
      c({ id: 1, last_message_at: '2026-12-01 10:00:00' }),
      c({ id: 2, last_message_at: '2026-12-03 10:00:00' }),
      c({ id: 3, last_message_at: '2026-12-03 10:00:00' }),
      c({ id: 4, last_message_at: null }),
    ];
    expect(sortConversations(list).map((x) => x.id)).toEqual([3, 2, 1, 4]);
  });
  it('filters by title, case-insensitive', () => {
    const list = [c({ id: 1, dm_name: 'Bia' }), c({ id: 2, type: 'GROUP', name: 'Team Bravo' }), c({ id: 3, dm_name: 'Caio' })];
    expect(filterConversations(list, ' bi ').map((x) => x.id)).toEqual([1]);
    expect(filterConversations(list, 'BRAVO').map((x) => x.id)).toEqual([2]);
    expect(filterConversations(list, '').length).toBe(3);
  });
  it('initials', () => {
    expect(initials('Ana Maria')).toBe('AM');
    expect(initials('bia')).toBe('B');
    expect(initials('')).toBe('?');
  });
});

describe('sortConversations with mixed UTC offsets', () => {
  it('orders by the instant, not by the text', () => {
    // 14:00-03:00 is 17:00Z and 13:00-05:00 is 18:00Z, so Florida is newer; raw strings say the opposite.
    const brazil = c({ id: 1, last_message_at: '2026-12-04 14:00:00-03:00' });
    const florida = c({ id: 2, last_message_at: '2026-12-04 13:00:00-05:00' });
    expect(sortConversations([brazil, florida]).map((x) => x.id)).toEqual([2, 1]);
    expect(sortConversations([florida, brazil]).map((x) => x.id)).toEqual([2, 1]);
  });
  it('puts missing values last and breaks ties by id desc', () => {
    const a = c({ id: 1, last_message_at: '2026-12-04T10:00:00+00:00' });
    const b = c({ id: 2, last_message_at: '2026-12-04 07:00:00-03:00' });
    const none = c({ id: 9, last_message_at: null });
    const bad = c({ id: 8, last_message_at: 'garbage' });
    expect(sortConversations([none, a, bad, b]).map((x) => x.id)).toEqual([2, 1, 9, 8]);
  });
});
