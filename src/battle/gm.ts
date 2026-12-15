// What the GM's battle screens show, from what the PC sends. Pure: no rule lives here (the server decides what a
// tap does and refuses what is not allowed); only labels and which control is on, as the PC's BATTLE page.
import type {
  AddPinValues, AttackEntry, Brush, CondField, CondValues, MenuItem, PinEdit, PinForm, PinFormSheet, RequestRow, ResolveBody, SessionRow,
} from '../api/gmBattle';
import { tileColor } from './format';

export const END_QUESTION = 'End this battle?';
export const DELETE_QUESTION = 'Delete this battle session and all its pins?';
export const OPACITY_RANGE = { min: 10, max: 100 };
export const OPACITY_STEP = 10;

/** The session selector's line, as the PC: "title  //  STATUS  //  ROUND n" (ROLLING while the round is 0). */
export function sessionLabel(row: Pick<SessionRow, 'title' | 'status' | 'battle_round'>): string {
  let label = `${row.title}  //  ${row.status}`;
  if (row.status === 'BATTLE') label += row.battle_round ? `  //  ROUND ${row.battle_round}` : '  //  ROLLING';
  return label;
}
export const sizeLabel = (row: Pick<SessionRow, 'grid_cols' | 'grid_rows'>): string => `${row.grid_cols} x ${row.grid_rows}`;

/** The session's phase from the server state (SETUP / ROLLING / BATTLE); '' while nothing is loaded. */
export const phaseOf = (state: { session?: { phase?: string } } | null): string => state?.session?.phase ?? '';

/** Which session buttons are on (the PC's rule, by phase): START in SETUP, ROLL MISSING while rolling, NEXT TURN in battle, END after SETUP. */
export function sessionButtons(phase: string): { start: boolean; missing: boolean; next: boolean; end: boolean } {
  return { start: phase === 'SETUP', missing: phase === 'ROLLING', next: phase === 'BATTLE', end: phase !== '' && phase !== 'SETUP' };
}

/** Brushes that paint one tile per tap (not MOVE PINS, PLACE DOOR or the fog brushes, which have their own modes). */
export function paintBrushes(brushes: Brush[]): Brush[] {
  return brushes.filter((b) => b.key !== null && b.key !== 'PLACE_DOOR' && b.key !== 'FOG_REVEAL' && b.key !== 'FOG_COVER');
}
export const brushColor = (brush: Brush, terrains: { name: string; color: string }[]): string =>
  brush.key === 'FLOOR' ? '#0f1a14' : tileColor(String(brush.key), terrains);

/** The pin standing on a cell (the topmost / first), or null. */
export function pinAt(pins: { id: number; grid_x: number; grid_y: number }[], x: number, y: number): any | null {
  return pins.find((p) => Number(p.grid_x) === x && Number(p.grid_y) === y) ?? null;
}
export const isDoor = (tiles: Record<string, string>, x: number, y: number): boolean => {
  const t = tiles[`${x},${y}`];
  return t === 'DOOR' || t === 'DOOR_OPEN';
};

export type TapAction = { kind: 'select'; pin: number } | { kind: 'move'; pin: number; x: number; y: number } | { kind: 'door'; x: number; y: number } | { kind: 'clear' };
/** SELECT mode: tap a pin selects it; tap a door opens / closes it (even with a pin selected); tap another empty cell with a pin selected moves it there. The server decides whether it is allowed. */
export function selectTap(
  state: { pins: any[]; session: { tiles?: Record<string, string> } }, selected: number | null, x: number, y: number,
): TapAction {
  const there = pinAt(state.pins, x, y);
  if (there) return { kind: 'select', pin: Number(there.id) };
  if (isDoor(state.session.tiles ?? {}, x, y)) return { kind: 'door', x, y };
  if (selected !== null) return { kind: 'move', pin: selected, x, y };
  return { kind: 'clear' };
}

/** Whole number from a text field, or null. */
export function wholeOf(text: string): number | null {
  const t = text.trim();
  return /^-?\d+$/.test(t) ? Number(t) : null;
}
export const clampTo = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));

// Background re-encoding: the PC scales the longest side to 1800 and saves JPEG 82; the server refuses over 3 MB decoded.
export const BG_MAX_SIDE = 1800;
export const BG_QUALITIES = [0.82, 0.6, 0.4];
export const BG_MAX_BYTES = 3 * 1024 * 1024;
export const BG_TOO_BIG = 'That image is too large (max 3 MB after compression).';
export const base64Bytes = (b64: string): number => Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
export function bgBox(width: number, height: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= BG_MAX_SIDE) return { width, height };
  const k = BG_MAX_SIDE / longest;
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/** What the pin card's menu and attacks depend on: the pin's own row (a board version that left it alone changes nothing). */
export const pinSignature = (pin: unknown): string => JSON.stringify(pin ?? null);

/** What the pin menu (battle_gm.pin_menu) also reads besides the selected pin's row: every pin's id / name / carry /
 *  follow fields (the follow list, the carry entries) and the condition types. */
export const menuSignature = (state: { pins?: any[]; condition_types?: unknown } | null | undefined): string =>
  JSON.stringify([
    (state?.pins ?? []).map((p) => [p?.id, p?.name, p?.carrying ?? null, p?.carried_by ?? null, p?.following ?? null]),
    state?.condition_types ?? null,
  ]);

// ------------------------------------------------------------------ pin editor
export const DELETE_PIN_QUESTION = (name: string): string => `Remove ${name} from the map?`;

/** The pin editor's fields as filled from a pin of the state (the PC's pin_editor_base: what the form starts from). */
export function pinEditBase(pin: any): { hp: number; max_hp: number; preset_initiative: number; move_speed: number; hidden: boolean; sheet_id: number | null } {
  return {
    hp: Number(pin.hp ?? 0), max_hp: Number(pin.max_hp ?? 1), preset_initiative: Number(pin.preset_initiative || 0),
    move_speed: pin.move_speed !== null && pin.move_speed !== undefined ? Number(pin.move_speed) : 5,
    hidden: !!pin.hidden, sheet_id: pin.sheet_id ?? null,
  };
}
/** Only the fields the GM changed from `base` (saving "hidden" must not write back an HP shown before damage came in);
 *  a newly linked ficha sends no HP (the ficha's VIDA wins, as the PC). */
export function touchedPin(base: ReturnType<typeof pinEditBase>, edited: ReturnType<typeof pinEditBase>): PinEdit {
  const out: PinEdit = {};
  if (edited.hp !== base.hp) out.hp = edited.hp;
  if (edited.max_hp !== base.max_hp) out.max_hp = edited.max_hp;
  if (edited.preset_initiative !== base.preset_initiative) out.preset_initiative = edited.preset_initiative;
  if (edited.move_speed !== base.move_speed) out.move_speed = edited.move_speed;
  if (edited.hidden !== base.hidden) out.hidden = edited.hidden;
  if (edited.sheet_id !== base.sheet_id) {
    out.sheet_id = edited.sheet_id;
    if (edited.sheet_id) delete out.hp;
  }
  return out;
}

// ------------------------------------------------------------------ add pin
export function addPinStart(form: PinForm): AddPinValues {
  return {
    kind: form.default_kind, name: '', sheet_id: null, copies: form.copies.default, max_hp: form.max_hp.default,
    preset_initiative: form.preset.default, user_id: null, hidden: false,
  };
}
/** The Add pin dialog's rules when a ficha is picked (the server's `ficha_rule`): its VIDA is the max HP, an empty name takes the ficha's, and an owner with an account makes the pin that player's. */
export function pickSheet(form: PinForm, v: AddPinValues, sheet: PinFormSheet | null): AddPinValues {
  if (!sheet) return { ...v, sheet_id: null };
  const next: AddPinValues = { ...v, sheet_id: sheet.id };
  if (form.ficha_rule.sets_max_hp) next.max_hp = sheet.vida;
  if (form.ficha_rule.fills_empty_name && !v.name.trim()) next.name = sheet.name;
  if (form.ficha_rule.disables_copies) next.copies = 1;
  if (form.ficha_rule.owner_makes_player && sheet.owner_user_id !== null) { next.kind = 'PLAYER'; next.user_id = sheet.owner_user_id; }
  return next;
}
/** Which fields the kind (and the ficha) leave on, from the server's `enables` / `ficha_rule`. */
export function addPinEnabled(form: PinForm, v: AddPinValues): { preset: boolean; player: boolean; copies: boolean; maxHp: boolean; kinds: boolean } {
  const e = form.enables[v.kind] ?? { preset: false, player: false, copies: false };
  const sheet = v.sheet_id !== null;
  return {
    preset: e.preset, player: e.player,
    copies: e.copies && !(sheet && form.ficha_rule.disables_copies),
    maxHp: !(sheet && form.ficha_rule.disables_max_hp), kinds: true,
  };
}

// ------------------------------------------------------------------ pin menu
/** The menu entries the pin panel offers as buttons: the PC's quick actions, follow / carry, without its own "Details" (EDIT), "Add condition" (ADD CONDITION) and "Delete" (DELETE). */
export function menuActions(items: MenuItem[]): MenuItem[] {
  const skip = (i: MenuItem) => i.separator || i.key === 'details' || i.key === 'add_pin' || i.key === 'delete_pin'
    || (i.items !== undefined && i.items.every((c) => c.separator || c.key === 'add_condition'));
  return items.filter((i) => !skip(i) && (i.key !== null || i.items !== undefined));
}
export const submenu = (item: MenuItem): MenuItem[] => (item.items ?? []).filter((c) => !c.separator);

// ------------------------------------------------------------------ NPC attacks
export const duplicateName = (name: string): string => (name || 'Ataque').slice(0, 26) + ' (2)';
export function attackEntry(v: { name: string; acerto: string; dano: string; categoria: string; on_hit: string }, ataque?: Record<string, any> | null): AttackEntry {
  const entry: AttackEntry = { name: v.name.trim(), acerto: v.acerto.trim(), dano: v.dano.trim(), categoria: v.categoria, on_hit: v.on_hit.trim() };
  if (ataque !== undefined) entry.ataque = ataque; // (null clears the shape; left out, the server keeps the stored one)
  return entry;
}
/** The stored attack of a pin as the form's fields (its `npc_attacks` entry, keys as the PC stores them). */
export function attackFields(stored: any | null, defaults: { categoria: string }): { name: string; acerto: string; dano: string; categoria: string; on_hit: string } {
  return {
    name: String(stored?.nome ?? ''), acerto: String(stored?.acerto ?? ''), dano: String(stored?.dano ?? ''),
    categoria: String(stored?.categoria ?? defaults.categoria), on_hit: String(stored?.condicao ?? ''),
  };
}
export const fireQuestion = (name: string, targets: string[]): string => `Attack with ${name}${targets.length ? `: ${targets.join(', ')}` : ''}?`;

// ------------------------------------------------------------------ requests
export type RequestLocal = { amount?: number; choice?: string; dice?: string; counter?: number; perks?: string[] };
export const requestAmount = (row: RequestRow, local?: RequestLocal): number => local?.amount ?? row.amount;
/** The ACCEPT / DENY body of one row: the amount only where the row takes one; the pick only for a picker row (NENHUMA = none); a perk only where the picked option enables it. */
export function requestBody(row: RequestRow, local: RequestLocal | undefined, accept: boolean): ResolveBody {
  const body: ResolveBody = { accept };
  if (!accept) return body;
  if (row.amount_editable) body.amount = requestAmount(row, local);
  const picker = row.picker;
  const choice = local?.choice ?? 'NENHUMA';
  if (picker && choice !== 'NENHUMA') {
    body.choice = choice;
    if (choice === 'CONTRA') {
      if (picker.dice.length) body.dice = local?.dice ?? picker.dice[0];
      else if (picker.takes_amount) body.counter_amount = local?.counter ?? 0;
    }
    const enabled = new Set(picker.perk_enabled[choice] ?? []);
    const ticked = (local?.perks ?? []).filter((k) => enabled.has(k));
    if (ticked.length) body.perks = ticked;
  }
  return body;
}
/** ACCEPT ALL / DENY ALL: each row's own amount (null: rolled when accepted). */
export function bulkAmounts(rows: RequestRow[], locals: Record<number, RequestLocal | undefined>): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const r of rows) out[String(r.id)] = r.amount_editable ? requestAmount(r, locals[r.id]) : null;
  return out;
}
export function bulkNotice(done: number, skipped: number): string {
  return `${done} answered` + (skipped ? `, ${skipped} already answered elsewhere` : '') + '.';
}

// ------------------------------------------------------------------ terrain and condition types
/** The colours of a terrain type (the server's form sends only the default one). */
export const TERRAIN_SWATCHES = [
  '#6b8e23', '#8b5a2b', '#a0522d', '#c2a14d', '#2e8b57', '#4682b4', '#708090', '#9370db', '#cd5c5c', '#ff7f50', '#556b2f', '#b0b0b0',
];
export const swatchList = (def: string): string[] => (TERRAIN_SWATCHES.includes(def.toLowerCase()) ? TERRAIN_SWATCHES : [def.toLowerCase(), ...TERRAIN_SWATCHES]);
/** Is a condition-type field on (the form's `enabled_by`: the effect other than NENHUM, or a ticked box)? */
export function fieldEnabled(field: CondField, values: CondValues): boolean {
  if (!field.enabled_by) return true;
  const by = values[field.enabled_by];
  return field.enabled_by === 'efeito' ? by !== 'NENHUM' : !!by;
}
/** The fields that differ from the stored values (an edit sends only these; the server keeps the rest). */
export function touchedValues(fields: CondField[], base: CondValues, edited: CondValues): CondValues {
  const out: CondValues = {};
  for (const f of fields) if (f.key !== 'name' && edited[f.key] !== base[f.key]) out[f.key] = edited[f.key];
  return out;
}

/** The attack a form opens on: the stored entry only if it is still the one the GM tapped (same name at that index); null = it changed on the PC. Captured once when the form opens. */
export function attackFormStart(stored: any | null, tappedName: string | null): any | null {
  return stored && String(stored.nome ?? '') === tappedName ? stored : null;
}
