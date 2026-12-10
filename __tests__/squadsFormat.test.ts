import { isMember, leaderChoices, leaderName, memberIds, pickable, requestLine, squadLine, toggle } from '../src/squads/format';

const u = (id: number, n: string) => ({ id, username: n.toLowerCase(), display_name: n, rank: null, division: null, role: 'USER' });
const users = [u(1, 'Ana'), u(2, 'Bia'), u(3, 'Caio')];

describe('squads format', () => {
  it('PC row and membership', () => {
    expect(squadLine({ id: 1, name: 'Alpha', member_count: 2, is_member: 1 })).toBe('Alpha // 2 MEMBERS // MEMBER');
    expect(squadLine({ id: 2, name: 'Beta', member_count: 0, is_member: 0 })).toBe('Beta // 0 MEMBERS // OPEN');
    expect(isMember({ id: 1, name: 'x', is_member: true })).toBe(true);
    expect(isMember({ id: 1, name: 'x' })).toBe(false);
  });
  it('request row and leader name', () => {
    expect(requestLine({ id: 9, squad_name: 'Alpha', display_name: 'Caio', request_text: 'let me in' })).toBe('#9 // Alpha // Caio // let me in');
    expect(leaderName({ id: 1, name: 'A', leader_id: 2 }, users)).toBe('Bia');
    expect(leaderName({ id: 1, name: 'A', leader_id: 8 }, users)).toBe('');
  });
  it('members and leaders', () => {
    expect(pickable(users, 1).map((x) => x.id)).toEqual([2, 3]);
    expect(memberIds([3, 2], 1, false)).toEqual([1, 2, 3]);
    expect(memberIds([3, 2], 1, true)).toEqual([2, 3]);
    expect(leaderChoices(users, [3], users[0], false).map((x) => x.id)).toEqual([1, 3]);
    expect(leaderChoices(users, [3], users[0], true).map((x) => x.id)).toEqual([3]);
    expect(toggle([1], 2)).toEqual([1, 2]);
    expect(toggle([1, 2], 1)).toEqual([2]);
  });
});
