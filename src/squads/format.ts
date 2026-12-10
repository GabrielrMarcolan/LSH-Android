// Texts and small list helpers for the ESQUADRÕES screen, copied from the PC (qt_app.open_squads and friends).
// Nothing here decides who may create, join or review: the server does and its refusal is shown as it comes.
import type { Squad, SquadRequest } from '../api/map';
import type { ChatUser } from '../api/chat';

export const REQUEST_SENT = 'Request submitted.';
export const NO_REQUESTS = 'There are no pending requests for your squads.';
export const NO_SQUADS = 'NO SQUADS YET.';
export const NEED_MEMBER = 'Select at least one squad member.';

/** "MEMBER" when I am in the squad, "OPEN" otherwise (the PC's wording). */
export const isMember = (s: Squad): boolean => Number(s.is_member) > 0;
export const membership = (s: Squad): string => (isMember(s) ? 'MEMBER' : 'OPEN');

/** PC row: "<name> // <n> MEMBERS // MEMBER|OPEN". */
export const squadLine = (s: Squad): string => `${s.name} // ${Number(s.member_count ?? 0)} MEMBERS // ${membership(s)}`;

/** The leader's display name, found in the user list ('' when unknown). */
export function leaderName(s: Squad, users: ChatUser[]): string {
  const u = users.find((x) => x.id === s.leader_id);
  return u ? u.display_name : '';
}

/** PC row: "#id // squad // name // text". */
export const requestLine = (r: SquadRequest): string =>
  `#${r.id} // ${r.squad_name ?? ''} // ${r.display_name ?? ''} // ${r.request_text ?? ''}`;

export const userLabel = (u: ChatUser): string => `${u.display_name} (${u.username})`;

/** Users that can be picked as members: everybody but me (the server adds the creator when it applies). */
export const pickable = (users: ChatUser[], myId: number): ChatUser[] => users.filter((u) => u.id !== myId);

/** The leader choices the PC offers: the chosen members, plus the creator when not an administrator. */
export function leaderChoices(users: ChatUser[], chosen: number[], me: ChatUser | null, admin: boolean): ChatUser[] {
  const ids = new Set(chosen);
  if (me && !admin) ids.add(me.id);
  const list = users.filter((u) => ids.has(u.id));
  if (me && !admin && !list.some((u) => u.id === me.id)) list.push(me);
  return list;
}

/** Members to send: the chosen ones, plus the creator when not an administrator (as the PC does), sorted, unique. */
export function memberIds(chosen: number[], myId: number, admin: boolean): number[] {
  return [...new Set(admin ? chosen : [...chosen, myId])].sort((a, b) => a - b);
}

export const toggle = (ids: number[], id: number): number[] => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
