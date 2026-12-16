// Pure ficha helpers (no rendering), so jest can test them. Texts are the PC's (app/qt_fichas.py);
// nothing here knows a game rule: numbers and explanations come from the server.
import type { Explain, Roll, Sheet } from '../api/sheets';
import { fitWithin } from '../chat/attachmentRules';

export const ATTRIBUTES = ['vigor', 'tecnica', 'mente', 'nucleo'] as const;
export const ATTRIBUTE_LABELS: Record<string, string> = { vigor: 'VIGOR', tecnica: 'TÉCNICA', mente: 'MENTE', nucleo: 'NÚCLEO' };
export const POWERS = ['emissor', 'intensificador', 'manipulador', 'acumulador'] as const;
export const POWER_LABELS: Record<string, string> = {
  emissor: 'EMISSOR', intensificador: 'INTENSIFICADOR', manipulador: 'MANIPULADOR', acumulador: 'ACUMULADOR',
};

export type SheetLine = { title: string; stats: string; down: boolean };

/** One list entry: `NAME ★  //  owner` (owner only for the GM), `❤ a/b   💡 c/d`, red when VIDA <= 0. */
export function sheetLine(sheet: Sheet, admin: boolean): SheetLine {
  const d = sheet.data;
  const star = d.principal ? ' ★' : '';
  const owner = admin && sheet.owner_name ? `  //  ${sheet.owner_name}` : '';
  return {
    title: `${sheet.name}${star}${owner}`,
    stats: `❤ ${d.vida_atual}/${d.vida}   💡 ${d.forca_vontade_atual}/${d.forca_vontade}`,
    down: Number(d.vida_atual) <= 0,
  };
}

/** The detail header's owner line. */
export function ownerLine(sheet: Sheet): string {
  const owner = sheet.owner_discord_id || 'no Discord owner';
  const who = sheet.owner_name ? ` (${sheet.owner_name})` : '';
  const changed = String(sheet.updated_by || '').replace('APP:', 'LSH app // ');
  return `Discord owner: ${owner}${who}   ·   last change: ${changed || '-'}`;
}

/** `🎲 NAME — LABEL (expr, modo): details → total` */
export function rollLine(r: Roll): string {
  const details = Array.isArray(r.details) ? (r.details as unknown[]).map(String).join(', ') : String(r.details ?? '');
  return `🎲 ${r.name} — ${r.label} (${r.expr}, ${r.modo}): ${details} → ${r.total}`;
}

export type ExplainLine = { kind: 'row' | 'text' | 'head' | 'bullet' | 'condition' | 'note'; text: string };

/** WHY THESE NUMBERS as structured lines (the PC's why_html, without markup). */
export function explainLines(explained: Explain | null | undefined): ExplainLine[] {
  if (!explained || Object.keys(explained).length === 0) return [];
  const out: ExplainLine[] = [];
  for (const row of explained.rows ?? []) {
    const total = row.total !== '' && row.total != null ? ` ${row.total}` : '';
    out.push({ kind: 'row', text: `${row.what}${total} = ${(row.parts ?? []).join('  ')}` });
  }
  if (explained.punch) out.push({ kind: 'text', text: String(explained.punch) });
  if (explained.perks?.length) {
    out.push({ kind: 'head', text: '🔬 PERKS' });
    for (const [name, text] of explained.perks) out.push({ kind: 'bullet', text: `${name} — ${text}` });
  } else if (!explained.research) {
    out.push({ kind: 'note', text: 'Research perks count on the main ficha (★) only.' });
  }
  if (explained.items?.length) {
    out.push({ kind: 'head', text: '🎒 EQUIPPED' });
    for (const [name, text] of explained.items) out.push({ kind: 'bullet', text: `${name} — ${text}` });
  }
  if (explained.conditions?.length) {
    out.push({ kind: 'head', text: '⚔ IN THE BATTLE NOW' });
    for (const text of explained.conditions) out.push({ kind: 'condition', text: String(text) });
  }
  return out;
}

/** The line under the list when the user's Discord is not linked (the PC's two texts). */
/** The refusal text a screen shows in an Alert: only the screen on top says it (the one under it just goes back). */
export const FICHA_GONE_TEXT = 'That ficha is no longer available.';
export function refusalAlert(focused: boolean, error: string | null): string | null {
  return focused ? error || FICHA_GONE_TEXT : null;
}

export function linkHint(admin: boolean): string {
  return admin
    ? "GM: you see every ficha. Link your own Discord ID with LINK DISCORD, and players' Discord owners with LINK DISCORD OWNERS on the PC."
    : 'Your Discord is not linked yet: LINK DISCORD gives you a code to type on Discord (!vincular) - then your fichas show up here.';
}

export function deleteQuestion(name: string, admin: boolean): string {
  return admin ? `Delete ${name}? Discord loses it too.` : `Ask the GM to delete ${name}?`;
}

export function barFraction(current: number, max: number): number {
  if (!(max > 0)) return 0;
  return Math.max(0, Math.min(1, current / max));
}

export type Die = { name: string; spec: Record<string, any> };

/** Custom dice the sheet lists: an equipped item's attack (item / padrao) is kept by the inventory. */
export function visibleDice(custom: Record<string, any> | undefined): Die[] {
  return Object.entries(custom ?? {})
    .filter(([, spec]) => !(spec && typeof spec === 'object' && (spec.item || spec.padrao)))
    .map(([name, spec]) => ({ name, spec: spec ?? {} }));
}

/** The key the PC sends to roll a custom die. */
export function rollKey(name: string): string {
  return name.trim().replace(/ /g, '_');
}

// PIN PICTURE: fits 256x256, under the server's 400 KB (base64 characters) limit.
export const PIN_SIDE = 256;
export const PIN_MAX_B64 = 400_000;
export function pinBox(width: number, height: number): { width: number; height: number } {
  return fitWithin(width, height, PIN_SIDE);
}
export function pinTooBig(b64: string): boolean {
  return b64.length > PIN_MAX_B64;
}

/** The fixed colours of the VIDA and FORÇA DE VONTADE bars on the ficha (game state, not theme chrome). */
export const VIDA_COLOR = '#45db88';
export const FV_COLOR = '#4aa3ff';
