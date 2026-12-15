// Pure helpers of the ficha EDIT form (no rendering): the form model, `collectChanges` (what the PC's
// qt_fichas `_collect` sends, but only the sections that changed) and the small texts. The phone never
// computes a limit: ranges come from the sheet's `rules`; the server decides what is allowed.
import type { Sheet, SheetRequest, UpdateChanges } from '../api/sheets';
import { ATTRIBUTES, POWERS, visibleDice } from './format';

export const MODES = ['qualitativo', 'quantitativo'] as const;
export const EQUIPMENT_SLOTS = ['cabeca', 'torso', 'pernas', 'botas', 'luvas', 'arma'] as const;
export const SLOT_LABELS: Record<string, string> = {
  cabeca: 'Cabeça', torso: 'Torso', pernas: 'Pernas', botas: 'Botas', luvas: 'Luvas', arma: 'Arma',
  apetrecho1: 'Apetrecho 1', apetrecho2: 'Apetrecho 2',
};
export const RESISTANCE_TYPES = ['fisico', 'arma', 'poder'] as const;
export const RESISTANCE_LABELS: Record<string, string> = { fisico: 'FÍSICO', arma: 'ARMA', poder: 'PODER' };

export type Range = { min: number; max: number };
export type DieForm = {
  /** The die's name in the sheet (its advanced fields follow it); null for a die added in the form. */
  origin: string | null; name: string; expr: string; modo: string;
  /** The attack shape (the server's spec); null = not an attack. Always sent on save (a rename keeps it). */
  ataque?: Record<string, any> | null;
  /** A stable id for the row (React key); rows made by tests may lack it. */
  uid?: string;
};
export type EditForm = {
  attributes: Record<string, number>;
  modes: Record<string, string>;
  powers: Record<string, number>;
  dice: DieForm[];
  /** The slots plus `apetrecho1` / `apetrecho2` (GM only). */
  equipment: Record<string, string>;
  movement_bonus: number;
  resistance: Record<string, number>;
};

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};

export function formFromSheet(sheet: Sheet): EditForm {
  const d = sheet.data;
  const equipment: Record<string, string> = {};
  const owned = d.equipamentos ?? {};
  for (const slot of EQUIPMENT_SLOTS) equipment[slot] = String(owned[slot] ?? '');
  const extras: string[] = Array.isArray(owned.apetrechos) ? owned.apetrechos.map(String) : [];
  equipment.apetrecho1 = extras[0] ?? '';
  equipment.apetrecho2 = extras[1] ?? '';
  return {
    attributes: Object.fromEntries(ATTRIBUTES.map((a) => [a, num(d.atributos?.[a])])),
    modes: Object.fromEntries(ATTRIBUTES.map((a) => [a, MODES.includes(d.dados?.[a]?.modo) ? d.dados[a].modo : 'qualitativo'])),
    powers: Object.fromEntries(POWERS.map((p) => [p, num(d.poderes?.[p])])),
    dice: visibleDice(d.dados?.custom).map(({ name, spec }) => ({
      uid: name, origin: name, name, expr: String(spec.expr ?? ''), modo: MODES.includes(spec.modo) ? spec.modo : 'quantitativo',
      ataque: spec.ataque && typeof spec.ataque === 'object' && Object.keys(spec.ataque).length ? spec.ataque : null,
    })),
    equipment,
    movement_bonus: num(d.movimento_bonus),
    resistance: Object.fromEntries(RESISTANCE_TYPES.map((k) => [k, num(d.resistencia?.[k])])),
  };
}

let dieCounter = 0;
export function newDie(): DieForm {
  dieCounter += 1;
  return { uid: `new${dieCounter}`, origin: null, name: 'novo_dado', expr: '1d6', modo: 'quantitativo', ataque: null };
}

/** 0..cap, but a value already above the cap may stay (or go down), like the PC's spins. */
export function attributeRange(cap: number | undefined, current: number): Range {
  return { min: 0, max: Math.max(num(cap), current) };
}

/** ± one step inside `range` (none: unbounded; the server refuses what is not allowed). */
export function stepValue(value: number, delta: number, range?: Range): number {
  const next = value + delta;
  if (!range) return next;
  return Math.max(range.min, Math.min(range.max, next));
}

/** The advanced fields of a die (everything but expr/modo/ataque): read-only on the phone, sent back unchanged.
 *  The attack shape (`ataque`) is edited in the form and sent explicitly. */
export function advancedOf(spec: Record<string, any> | undefined): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(spec ?? {})) if (k !== 'expr' && k !== 'modo' && k !== 'ataque') out[k] = v;
  return out;
}

const COMPACT_LABELS: Record<string, string> = {
  ataque: 'attack', custo_fv: 'FV cost', acerto: 'hit', categoria: 'category', condicao: 'on hit', si_mesmo: 'self',
};
/** A short read-only line of the advanced fields, '' when there are none. */
export function advancedText(spec: Record<string, any> | undefined): string {
  return Object.entries(advancedOf(spec))
    .map(([k, v]) => `${COMPACT_LABELS[k] ?? k}: ${typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v)}`)
    .join(' · ');
}

/** The name the server stores: spaces -> `_`, at most 30 characters. */
export const dieKey = (name: string) => name.trim().replace(/ /g, '_').slice(0, 30);

/** Two rows that end up with the same stored name (the later one would silently replace the first). */
export function hasDuplicateDice(dice: DieForm[]): boolean {
  const seen = new Set<string>();
  for (const d of dice) {
    const key = dieKey(d.name);
    if (!key || !d.expr.trim()) continue;
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}

/** The form reloads from the sheet when it has no unsaved edits and the sheet changed elsewhere. */
export function shouldReload(dirty: boolean, originalVersion: number | undefined, currentVersion: number | undefined): boolean {
  return !dirty && originalVersion !== undefined && currentVersion !== undefined && originalVersion !== currentVersion;
}

/** The custom dice as the PC sends them: name -> {expr, modo, + advanced fields of the original}. */
function dieTable(original: Sheet, dice: DieForm[]): Record<string, any> {
  const custom = original.data.dados?.custom ?? {};
  const out: Record<string, any> = {};
  for (const die of dice) {
    const name = dieKey(die.name);
    const expr = die.expr.trim();
    if (!name || !expr) continue;
    const kept = die.origin !== null ? advancedOf(custom[die.origin]) : {};
    // (always explicit: the server keeps a stored shape by die name, so a rename would lose it if it were omitted)
    const stored = die.origin !== null ? custom[die.origin]?.ataque : undefined;
    const ataque = die.ataque !== undefined ? die.ataque : stored && typeof stored === 'object' && Object.keys(stored).length ? stored : null;
    out[name] = { expr, modo: die.modo, ...kept, ataque };
  }
  return out;
}

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}
const same = (a: unknown, b: unknown) => stable(a) === stable(b);

/** Only the sections that changed; GM-only ones only when `admin`. {} = nothing to send. */
export function collectChanges(original: Sheet, form: EditForm, admin = false): UpdateChanges {
  const before = formFromSheet(original);
  const out: UpdateChanges = {};
  if (!same(before.attributes, form.attributes)) out.attributes = { ...form.attributes };
  if (!same(before.modes, form.modes)) out.modes = { ...form.modes };
  if (!same(before.powers, form.powers)) out.powers = { ...form.powers };
  const table = dieTable(original, form.dice);
  if (!same(dieTable(original, before.dice), table)) out.custom_dice = table;
  if (admin) {
    const slots = (e: Record<string, string>) => ({
      ...Object.fromEntries(EQUIPMENT_SLOTS.map((s) => [s, (e[s] ?? '').trim()])),
      apetrechos: [e.apetrecho1, e.apetrecho2].map((t) => (t ?? '').trim()).filter(Boolean),
    });
    if (!same(slots(before.equipment), slots(form.equipment))) out.equipment = slots(form.equipment);
    if (before.movement_bonus !== form.movement_bonus) out.movement_bonus = form.movement_bonus;
    if (!same(before.resistance, form.resistance)) out.resistance = { ...form.resistance };
  }
  return out;
}

export function isDirty(original: Sheet, form: EditForm, admin = false): boolean {
  return Object.keys(collectChanges(original, form, admin)).length > 0;
}

/** The PC's status line after a save (qt_fichas `_saved`): a player's change is a request. */
export function savedToast(result: { pending?: boolean; summary?: string } | null | undefined): string {
  if (result && result.pending) return `📨 SENT TO THE GM // ${result.summary ?? ''}`;
  if (result && typeof result === 'object') return 'Nothing changed';
  return 'Saved';
}

const KINDS: Record<string, string> = { EDIT: 'change', CREATE: 'new ficha', DELETE: 'delete' };
export function requestKind(kind: string): string {
  return KINDS[kind] ?? kind;
}

/** One request as the PC's table shows it: WHO, FICHA, WHAT, CHANGE (summary), WHEN (raw server time). */
export function requestRow(r: SheetRequest): { who: string; ficha: string; what: string; summary: string; when: string } {
  return {
    who: r.requester_name || '?', ficha: String(r.sheet_name ?? ''), what: requestKind(String(r.kind ?? '')),
    summary: String(r.summary ?? ''), when: String(r.created_at ?? ''),
  };
}

/** A decided request as the PC lists it: `✔ who // ficha: summary — “note”`. */
export function decidedLine(r: SheetRequest): string {
  const mark = r.status === 'ACCEPTED' ? '✔' : '✖';
  const note = r.note ? `  — “${r.note}”` : '';
  return `${mark} ${r.requester_name || '?'} // ${r.sheet_name ?? ''}: ${r.summary ?? ''}${note}`;
}

/** The PC's help note under the NEW FICHA form (qt_fichas `new_sheet`). */
export function newSheetNote(limit: number): string {
  return `Atributos de 0 a ${limit} · VIDA = 10 + 10 × VIGOR · FV = 10 + 10 × MENTE\n`
    + 'MOVIMENTO = 3 + (VIGOR + TÉCNICA) / 2 · NÚCLEO dá os pontos de poder';
}
