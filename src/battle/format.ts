// Pure helpers for the BATALHA tab: colours and texts copied from the PC's battle board (qt_session.py,
// qt_turnorder.py, qt_fx.py, qt_perks.py, qt_app.py battle page), the overlay cell sets, which buttons the
// payload shows, and the texts of results. No game rule lives here: the server's state, reach and preview
// say what is possible; this only decides how to draw and word it.

export const KIND_COLORS: Record<string, string> = { PLAYER: '#2f7fe0', ALLY: '#2fa866', ENEMY: '#d03a3a' };
export const STATE_COLORS: Record<string, string | null> = { INTACT: null, HURT: '#ff9d45', DEFEATED: '#6f7d74' };
export const TILE_COLORS: Record<string, string> = {
  WALL: '#3b403b', DOOR: '#8a5a24', DOOR_OPEN: '#3a2d1c', COVER: '#6b5a3a', WATER: '#1f4f7a', HAZARD: '#7a1f2a',
};
export const CUSTOM_TERRAIN_COLOR = '#5f6b3a';
export const FLOOR = '#0f1a14';
export const GRID_LINE = '#22392c';
export const TARGET_COLORS = {
  valid: '#4da3ff', trajectory: '#ffd84d', affected: '#ff4d4d', affectedEdge: '#ff9a9a', invalid: '#9aa3a0',
  selected: '#ffffff', chain: '#c58bff',
} as const;
export const EFFECT_COLORS: Record<string, string> = { ZONA: '#b05cff', ARMADILHA: '#ff9f1c', BARREIRA: '#5ce1ff' };
export const ACCENT = '#54f5a1';
export const TILE_LABELS: Record<string, string> = {
  WALL: 'WALL', COVER: 'HALF COVER', WATER: 'WATER', HAZARD: 'HAZARD', DOOR: 'DOOR (closed)', DOOR_OPEN: 'DOOR (open)',
};
/** The server's own refusal for "no live battle" (battle.py NO_BATTLE); the phone shows it as given. */
export const NO_BATTLE_TEXT = 'There is no live battle for you right now.';
export const PIN_GONE_TEXT = 'Your pin is no longer in this battle.';

type Loose = { [key: string]: any };
export type Cell = [number, number];

/** The colour a tile is painted with: built-in, the GM's terrain (sent with the state), else plain olive. */
export function tileColor(tile: string, terrains: { name: string; color: string }[] = []): string {
  return TILE_COLORS[tile] ?? terrains.find((t) => t.name === tile)?.color ?? CUSTOM_TERRAIN_COLOR;
}

export const cellKey = (x: number, y: number): string => `${x},${y}`;

/** Up to two initials of a pin's name ('?' without a name), as the PC's token. */
export function initials(name: unknown): string {
  const parts = String(name ?? '?').split(/\s+/).filter(Boolean).slice(0, 2);
  return (parts.map((p) => p[0]).join('').toUpperCase() || '?').slice(0, 2);
}

/** A data URI for a pin picture (base64 PNG / JPEG / WEBP; the PC loads any of them). */
export function tokenUri(b64: string): string {
  const mime = b64.startsWith('/9j/') ? 'image/jpeg' : b64.startsWith('UklGR') ? 'image/webp' : 'image/png';
  return `data:${mime};base64,${b64}`;
}

/** `known` of GET battle: "sheet:version,..." of the pictures the phone already has. */
export function knownTokens(tokens: Record<string, { version: number }>): string {
  return Object.keys(tokens).sort((a, b) => Number(a) - Number(b)).map((id) => `${id}:${tokens[id].version}`).join(',');
}

/** The HP bar of a pin, only where the payload gave numbers (an enemy's HP never reaches a player). */
export function hpBar(pin: Loose): { fraction: number; color: string; text: string } | null {
  if (pin.hp === null || pin.hp === undefined || !pin.max_hp) return null;
  const fraction = Math.max(0, Math.min(1, Number(pin.hp) / Math.max(1, Number(pin.max_hp))));
  return { fraction, color: fraction > 0.6 ? '#45db88' : fraction > 0.3 ? '#e6c45a' : '#ff4d5a', text: `${pin.hp}/${pin.max_hp}` };
}

/** The orange of condition lines and tags on the phone (text) and its border tint. */
export const CONDITION_COLOR = '#ffb36b';
export const CONDITION_BORDER = '#8a5a2a';

/** The FV bar (only the pins whose ficha the viewer owns carry it). */
export function fvBar(pin: Loose): number | null {
  if (pin.fv === null || pin.fv === undefined || !pin.max_fv) return null;
  return Math.max(0, Math.min(1, Number(pin.fv) / Math.max(1, Number(pin.max_fv))));
}

/** The condition tags above a token: up to three of three letters (+ rounds), then "+N". */
export function conditionTags(pin: Loose): string[] {
  const list: Loose[] = Array.isArray(pin.conditions) ? pin.conditions : [];
  const tags = list.slice(0, 3).map((c) => String(c.name ?? '?').slice(0, 3) + (c.rounds ? `·${c.rounds}` : ''));
  if (list.length > 3) tags.push(`+${list.length - 3}`);
  return tags;
}

// ------------------------------------------------------------------ turn order
export const STATE_LABELS: Record<string, string> = { INTACT: 'OK', HURT: 'HURT', DEFEATED: 'DOWN' };

/** The pins in the server's order (its `order` ids), then any pin it left out (the roll is pending). */
export function orderedPins(state: Loose | null): Loose[] {
  if (!state) return [];
  const pins: Loose[] = state.pins ?? [];
  const byId = new Map<number, Loose>(pins.map((p) => [p.id, p]));
  const out: Loose[] = [];
  for (const id of state.order ?? []) { const p = byId.get(id); if (p) { out.push(p); byId.delete(id); } }
  for (const p of pins) if (byId.has(p.id)) out.push(p);
  return out;
}

/** 'who acts now / next' per pin of the strip. */
export function turnCards(state: Loose | null): { pin: Loose; current: boolean; next: boolean }[] {
  const pins = orderedPins(state);
  const turn = state?.session?.status === 'BATTLE' ? state.session.turn_pin_id : null;
  const at = pins.findIndex((p) => p.id === turn);
  return pins.map((pin, i) => ({ pin, current: i === at, next: at >= 0 && pins.length > 1 && i === (at + 1) % pins.length }));
}

/** The initiative badge text of a pin ('' when it has none). */
export function initiativeBadge(pin: Loose): string {
  if (pin.awaiting_roll) return '🎲 ?';
  return pin.initiative !== null && pin.initiative !== undefined ? `⚡${pin.initiative}` : '';
}

/** State tag of a pin: 'OK' / 'HURT' / 'DOWN' (+ HIDDEN). */
export function stateText(pin: Loose): string {
  return (STATE_LABELS[String(pin.state ?? 'INTACT')] ?? String(pin.state)) + (pin.hidden ? ' · HIDDEN' : '');
}

/** The line of what is left of the acting pin's turn (the PC's turn card). */
export function turnLine(pin: Loose): string {
  const a = pin.actions;
  if (!a) return '';
  const extra = Object.values(a.extra ?? {}).reduce((sum: number, n: any) => sum + Number(n), 0);
  const parts = [a.standard ? '⚔ ACTION READY' : '⚔ ACTION USED'];
  if (extra) parts.push(`+${extra} EXTRA`);
  if (pin.move_left !== null && pin.move_left !== undefined) parts.push(`👣 ${pin.move_left} BLOCKS${a.ran ? ' · RAN' : ''}`);
  return parts.join('  ·  ');
}

// ------------------------------------------------------------------ my pin panel
export function ownPin(state: Loose | null): Loose | null {
  return (state?.pins ?? []).find((p: Loose) => p.own) ?? null;
}

export function isMyTurn(state: Loose | null, pin: Loose | null): boolean {
  return !!pin && state?.session?.phase === 'BATTLE' && state.session.turn_pin_id === pin.id;
}

/** The vitals line of the panel, from what the payload gave. */
export function vitalsLine(pin: Loose, phase: string): string {
  const parts: string[] = [];
  if (pin.state === 'DEFEATED') parts.push('DOWN');
  if (pin.hp !== null && pin.hp !== undefined) parts.push(`VIDA ${pin.hp}/${pin.max_hp}`);
  if (pin.fv !== null && pin.fv !== undefined) parts.push(`FV ${pin.fv}/${pin.max_fv}`);
  if ((pin.initiative === null || pin.initiative === undefined) && phase !== 'SETUP') parts.push('no initiative yet');
  return parts.join(' · ');
}

/** One line per condition ("Name — summary · from X"). */
export function conditionLines(pin: Loose): string[] {
  return (pin.conditions ?? []).map((c: Loose) => {
    let detail = c.summary || (c.rounds ? `${c.rounds} rd` : '');
    if (c.from) detail = (detail ? `${detail} · ` : '') + `from ${c.from}`;
    return String(c.name) + (detail ? ` — ${detail}` : '');
  });
}

/** My requests the GM has not answered (the PC panel's "waiting for the GM" lines). */
export function waitingLines(state: Loose | null, pin: Loose): string[] {
  const out: string[] = [];
  for (const r of state?.requests ?? []) {
    if (r.pin_id !== pin.id) continue;
    const reaction = r.payload?.reacao ?? {};
    let what = String(r.label ?? '');
    if (r.kind === 'PERK') what = `✨ ${what}`;
    else if (r.kind !== 'MOVE') what += ` → ${r.target_name}`;
    if (reaction.estado === 'AGUARDANDO' && reaction.quem === 'JOGADOR') {
      out.push(`⏳ ${what} — waiting for ${r.target_name}'s reaction`);
      continue;
    }
    if (reaction.estado === 'FEITA') what += ` · ${reaction.texto ?? ''}`;
    out.push(`⏳ ${what}${r.kind === 'MOVE' || r.kind === 'ACTION' ? ' (out of turn)' : ''} — waiting for the GM`);
  }
  return out;
}

export type SaveButton = { condition: string; label: string; disabled: boolean };
const ATTRIBUTE_LABELS: Record<string, string> = { vigor: 'VIGOR', tecnica: 'TÉCNICA', mente: 'MENTE', nucleo: 'NÚCLEO' };
export const attributeLabel = (key: string): string => ATTRIBUTE_LABELS[key] ?? key;

/** Which action buttons the panel shows, from the payload's own fields (the PC's `_show_me_box`). */
export function panelButtons(state: Loose | null, pin: Loose | null): {
  move: boolean; attack: boolean; dash: boolean; aura: boolean | null; reforco: number; perk: boolean;
  saves: SaveButton[]; attributes: string[]; dice: string[]; d20: boolean; awaitingRoll: boolean;
} {
  const none = { move: false, attack: false, dash: false, aura: null, reforco: 0, perk: false, saves: [], attributes: [], dice: [], d20: false, awaitingRoll: false };
  if (!state || !pin) return none;
  const phase = state.session?.phase;
  const live = phase === 'BATTLE';
  const down = pin.state === 'DEFEATED';
  const turn = isMyTurn(state, pin);
  const actions = pin.actions;
  const saves: SaveButton[] = [];
  if (turn) {
    for (const c of pin.conditions ?? []) {
      const save = c.custom?.save;
      if (!save) continue;
      const tried = c.save_round === state.session.battle_round;
      saves.push({ condition: c.name, label: `SAVE ${c.name} (${attributeLabel(save.dados)} ≥ ${save.cd})`, disabled: tried });
    }
  }
  const attackKeys = Object.keys(pin.attacks ?? {});
  const dice: string[] = Array.isArray(pin.custom_dice) ? pin.custom_dice : [];
  return {
    move: (live || phase === 'ROLLING') && !down && (pin.carried_by === null || pin.carried_by === undefined),
    attack: live && !down && dice.length + attackKeys.length > 0,
    dash: live && !!actions && !!actions.standard && !actions.ran && !down,
    aura: live && pin.aura && typeof pin.aura === 'object' ? !!pin.aura.on : null,
    reforco: live ? Number(pin.reforco || 0) : 0,
    perk: live && !!pin.sheet_id,
    saves,
    attributes: Object.keys(pin.attribute_dice ?? {}),
    dice,
    d20: true,
    awaitingRoll: !!pin.awaiting_roll && phase !== 'SETUP',
  };
}

/** The label of one attack/die in the picker, with what it rolls (ACERTO / DANO) when the payload says. */
export function attackLabel(pin: Loose, key: string): string {
  const info = pin.dice_info?.[key];
  const shaped = !!pin.attacks?.[key];
  const parts: string[] = [];
  if (info?.acerto) parts.push(`ACERTO ${info.acerto}`);
  if (info?.dano) parts.push(`${info.cura ? 'CURA' : 'DANO'} ${String(info.dano).replace(/^-/, '')}`);
  const cost = pin.fv_costs?.[key];
  if (cost) parts.push(`-${cost} FV`);
  return `${shaped ? '⌖ ' : ''}${key}${parts.length ? `  ·  ${parts.join(' · ')}` : ''}`;
}

/** The dice a player may aim: the custom dice (the attack shapes are part of them). */
export function attackKeys(pin: Loose): string[] {
  const dice: string[] = Array.isArray(pin.custom_dice) ? pin.custom_dice : [];
  const extra = Object.keys(pin.attacks ?? {}).filter((k) => !dice.includes(k));
  return [...dice, ...extra];
}

// ------------------------------------------------------------------ overlays
export type CellSet = Set<string>;
const toSet = (cells: unknown): CellSet => {
  const out: CellSet = new Set();
  if (Array.isArray(cells)) for (const c of cells) if (Array.isArray(c) && c.length >= 2) out.add(cellKey(Number(c[0]), Number(c[1])));
  return out;
};

/** The reach overlay: {cell -> blocks it costs} from the server's cells ([x, y, cost]). */
export function reachCells(reach: Loose | null): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of reach?.cells ?? []) out.set(cellKey(Number(c[0]), Number(c[1])), Number(c[2]));
  return out;
}

export type Overlay = {
  reach: Map<string, number>; origin: Cell | null; barrier: CellSet;
  valid: CellSet; blocked: CellSet; fire: CellSet; area: CellSet; swept: CellSet; path: CellSet; lasting: CellSet;
  chain: [Cell, Cell][]; aim: Cell | null; impact: Cell | null;
};

/** Every set the board paints on top of the tiles, from the server's reach / preview answers. */
export function overlaySets(reach: Loose | null, preview: Loose | null): Overlay {
  const shot = preview?.shot ?? null;
  return {
    reach: reachCells(reach),
    origin: reach?.origin ? [Number(reach.origin[0]), Number(reach.origin[1])] : null,
    barrier: toSet(reach?.blocked),
    valid: toSet(preview?.valid), blocked: toSet(preview?.blocked), fire: toSet(preview?.fire),
    area: toSet(shot?.area), swept: toSet(shot?.swept), path: toSet(shot?.path), lasting: toSet(shot?.lasting),
    chain: (shot?.chain ?? []).map((p: any) => [[Number(p[0][0]), Number(p[0][1])], [Number(p[1][0]), Number(p[1][1])]] as [Cell, Cell]),
    aim: preview?.aim ? [Number(preview.aim[0]), Number(preview.aim[1])] : null,
    impact: shot?.impact ? [Number(shot.impact[0]), Number(shot.impact[1])] : null,
  };
}

/** One SVG path (a rectangle per cell) for a set of cells; `cell` is the cell size. */
export function cellsPath(cells: Iterable<string>, cell: number): string {
  const out: string[] = [];
  for (const key of cells) {
    const [x, y] = key.split(',').map(Number);
    if (Number.isFinite(x) && Number.isFinite(y)) out.push(`M${x * cell} ${y * cell}h${cell}v${cell}h${-cell}z`);
  }
  return out.join('');
}

/** The fog as horizontal runs of unrevealed cells (the PC's `_paint_fog`): [x, y, length]. */
export function fogRuns(cols: number, rows: number, revealed: string[]): [number, number, number][] {
  const seen = new Set(revealed);
  const runs: [number, number, number][] = [];
  for (let y = 0; y < rows; y++) {
    let x = 0;
    while (x < cols) {
      if (seen.has(cellKey(x, y))) { x += 1; continue; }
      const start = x;
      while (x < cols && !seen.has(cellKey(x, y))) x += 1;
      runs.push([start, y, x - start]);
    }
  }
  return runs;
}

/** Whether a tap on `cell` while moving should be sent: on the turn only inside the server's reach (the cell
 *  list is the server's); out of turn the server decides (it files a request for the GM). */
export function moveTapAllowed(reach: Loose | null, cell: Cell): boolean {
  if (!reach) return false;
  if (!reach.on_turn) return true;
  return reachCells(reach).has(cellKey(cell[0], cell[1]));
}

// ------------------------------------------------------------------ reactions
export const REACTION_LABELS: Record<string, string> = { ESQUIVA: '💨 ESQUIVA', BLOQUEIO: '🛡 BLOQUEIO', CONTRA: '🔁 CONTRA-ATAQUE', NENHUMA: '😶 NO REACTION' };
export const STEEL_PERK = 'bsh_resistencia';
export const INSTINCT_PERK = 'neu_instintiva';
/** The "(n)" of the PC's buttons: the value when the test comes out 15+ (rx.TEST_BONUS). */
export const TEST_BONUS = 3;

export type ReactionButton = { key: 'ESQUIVA' | 'BLOQUEIO' | 'CONTRA' | 'NENHUMA'; label: string; tip: string; disabled: boolean };

/** The reaction buttons of one pending reaction, with the server's option values and its `spent` refusal. */
export function reactionButtons(item: Loose): ReactionButton[] {
  const options = item.options ?? {};
  const shown = (value: unknown): { n: number; text: string } => {
    const n = Number(value);
    return value === null || value === undefined || !Number.isFinite(n) ? { n: NaN, text: '?' } : { n, text: String(n) };
  };
  const bonus = (v: { n: number; text: string }) => (Number.isNaN(v.n) ? '?' : String(v.n + TEST_BONUS));
  const dodge = shown(options.ESQUIVA?.value);
  const block = shown(options.BLOQUEIO?.value);
  const counter = shown(options.CONTRA?.value);
  const spent = String(item.spent ?? '');
  const noCounter = !(item.counter_dice ?? []).length;
  return [
    { key: 'ESQUIVA', label: `${REACTION_LABELS.ESQUIVA} ${dodge.text} (${bonus(dodge)})`, tip: `${dodge.text}, or ${bonus(dodge)} if your VIGOR test comes out 15+. Works: no damage.`, disabled: !!spent },
    { key: 'BLOQUEIO', label: `${REACTION_LABELS.BLOQUEIO} ${block.text} (${bonus(block)})`, tip: `${block.text}, or ${bonus(block)} if your TÉCNICA test comes out 15+. Works: damage ÷ 2 − VIGOR. Fails: damage − (1 + VIGOR ÷ 2)`, disabled: !!spent },
    { key: 'CONTRA', label: `${REACTION_LABELS.CONTRA} ${counter.text}`, tip: noCounter ? 'You need an attack (custom die) to strike back with' : 'You take the hit; if it works you strike back', disabled: !!spent || noCounter },
    { key: 'NENHUMA', label: REACTION_LABELS.NENHUMA, tip: 'Keep your reaction for later this round', disabled: false },
  ];
}

export const REACTION_HELP = "ESQUIVA: no damage · BLOQUEIO: less damage, even if it fails · CONTRA: take the hit, then strike back · (n) = with 15+ on the test";

/** The reaction waiting for this viewer's pin (the first one), from the state the server gave. */
export function pendingReaction(reactions: Loose[] | null | undefined): Loose | null {
  return reactions && reactions.length ? reactions[0] : null;
}

// ------------------------------------------------------------------ result texts
/** The roll text of the PC's `_battle_roll` result line (rolls and attacks). */
export function rollText(roll: Loose): string {
  const details = (roll.details ?? []).map(String).join(', ');
  let text = `🎲 ${roll.label} (${roll.expr}, ${roll.modo}): ${details} → ${roll.total}`;
  const hit = roll.acerto_roll;
  const later = roll.total === null || roll.total === undefined;
  if (hit) {
    text = `🎯 ACERTO ${hit.total} (${hit.expr}: ${(hit.details ?? []).map(String).join(', ')})\n`
      + (later ? `💥 DANO ${roll.label} (${roll.expr}): rolled ${roll.out_of_turn ? 'if the GM accepts' : 'after the reaction'}`
        : `💥 DANO ${roll.label} (${roll.expr}): ${details} → ${roll.total}`);
  }
  if (roll.placed) text = `📍 ${roll.label} placed`;
  if (roll.missed) text = `💨 ${roll.label} at the ${roll.target}: nothing there`;
  if (roll.cost_text) text += `  💡 ${roll.cost_text}`;
  else if (roll.fv_cost) text += `  💡 -${roll.fv_cost} FV`;
  const effect = roll.effect;
  if (effect) {
    const word = ({ ZONA: 'zone', ARMADILHA: 'trap', BARREIRA: 'barrier' } as Record<string, string>)[effect.kind] ?? 'effect';
    text += `  📍 ${word} on ${effect.cells} tile(s) for ${effect.rounds} round(s)`;
  }
  if (roll.out_of_turn) text += '  ⏳ NOT YOUR TURN // sent to the GM: nothing happens (no FV, no damage) unless they ACCEPT';
  else if (roll.placed || roll.missed) { /* nothing more */ }
  else if (later && roll.pending) text += `  ⏳ attack on ${roll.target} sent to the GM: reaction first, then the damage`;
  else if (later) text += `  ⏳ ${roll.target} reacts first, then the damage is rolled`;
  else if (roll.area && roll.pending) text += `  ⏳ ${roll.total} damage to ${roll.target} sent to the GM (waiting for ACCEPT)`;
  else if (roll.area) {
    const down = Object.entries(roll.states ?? {}).filter(([, s]) => s === 'DEFEATED').map(([n]) => n);
    text += `  💥 ${roll.total} damage to ${roll.target}` + (down.length ? ` — DEFEATED: ${down.join(', ')}` : '');
  } else if (roll.target && roll.pending) text += `  ⏳ ${roll.total} damage to ${roll.target} sent to the GM (waiting for ACCEPT)`;
  else if (roll.target) text += `  💥 ${roll.total} damage to ${roll.target}` + (roll.state === 'DEFEATED' ? ' — DEFEATED' : '');
  return text;
}

/** A move's answer: out of turn it is only a request for the GM (`pending`). */
export function moveText(result: Loose | null): string {
  return result?.pending ? 'SENT TO THE GM' : 'MOVED';
}

export function reactText(result: Loose): string {
  return `⚔ ${result?.texto ?? ''}` + (result?.applied ? '' : ' // the GM applies it');
}

export function saveText(name: string, result: unknown): string {
  const passed = Array.isArray(result) ? !!result[0] : !!result;
  return `SAVE vs ${name} // ${passed ? 'PASSED — it ended' : 'FAILED'}`;
}

export function perkText(result: Loose): string {
  return ('PERK // ' + (result?.pending ? 'waiting for the GM' : result?.text || 'used')).slice(0, 160);
}

export function dashText(result: unknown): string {
  return typeof result === 'number' ? `RUNNING // ${result} blocks this turn` : 'RUNNING';
}

// ------------------------------------------------------------------ perks (USAR PERK)
export const NO_PERKS_TEXT = 'No battle perks to use yet: research them on the RESEARCH page. They work on your main ficha (★).';
export const TARGET_LABELS: Record<string, string> = {
  INIMIGO: 'an enemy you can see', ALIADO: 'an ally', ALIADO_ADJ: 'an ally next to you', ALIADO_OU_VOCE: 'you or an ally next to you',
  CAIDO_ADJ: 'an ally down (0 VIDA) next to you', CAIDO: 'an ally down (0 VIDA)', QUALQUER: 'anyone up to {alcance} blocks away (the centre)',
};

/** One line: what kind of use a perk is (qt_perks.how_text). */
export function perkHow(option: Loose): { text: string; kind: 'react' | 'app' | 'test' | 'gm' } {
  if (option.reaction && !option.test) return { text: 'REACT! BOX', kind: 'react' };
  if (option.direct) return { text: 'THE APP APPLIES IT', kind: 'app' };
  if (option.test) return { text: `GM APPROVES · +${option.test_bonus || 3} ON A TEST`, kind: 'test' };
  return { text: 'THE GM APPROVES', kind: 'gm' };
}

/** What a perk needs from the player before it is sent (the PC dialog's parameters). The target list is every
 *  visible pin: the server refuses a target that does not fit and says why. */
export function perkParams(option: Loose, holder: Loose | null = null): { target: string | null; choices: { value: string; label: string }[] | null; optionalChoice: boolean; amount: [number, number] | null; note: string | null; button: string } {
  const spec: Loose = option.spec ?? {};
  const target = spec.alvo ? String(TARGET_LABELS[spec.alvo] ?? spec.alvo).replace('{alcance}', String(spec.alcance || 4)).toUpperCase() : null;
  let choices: { value: string; label: string }[] | null = null;
  if (spec.escolhas) choices = (spec.escolhas as string[]).map((v) => ({ value: v, label: v }));
  if (spec.rolagem) choices = [{ value: 'dano', label: 'Your last hit that landed' }, { value: 'rolagem', label: 'Your last roll' }];
  const optionalChoice = spec.condicao === 'VOCE';
  if (spec.condicao) {
    const names: string[] = (holder?.conditions ?? []).map((c: Loose) => String(c.name));
    choices = names.map((v) => ({ value: v, label: v }));
  }
  if (option.test && !option.direct) choices = (option.test as string[]).map((v) => ({ value: v, label: attributeLabel(v) }));
  const amount: [number, number] | null = spec.quantia ? [Number(spec.quantia[0]), Number(spec.quantia[1])] : null;
  const direct = !!option.direct && !(option.reaction && !option.test);
  const note = !direct ? (option.test ? "What for? (e.g. 'resisting the explosion')" : 'How / on whom?') : null;
  return { target, choices, optionalChoice, amount, note, button: direct ? '✨ USE IT' : 'ASK THE GM' };
}

/** Why a perk cannot be sent now ('' = it can), from the payload only. */
export function perkBlocked(option: Loose, pin: Loose): string {
  if (option.reaction && !option.test) return "Not from here: it's in the REACT! box when an attack comes.";
  if (option.left === 0 && !option.test) return `Already used (${option.limit}).`;
  const spec: Loose = option.spec ?? {};
  if (option.direct) {
    const actions = pin.actions;
    if (spec.acao === 'padrao') {
      if (!actions) return 'On your own turn: it costs your standard action.';
      if (!actions.standard) return 'Your standard action is already used this turn.';
    }
    const cost = Number(spec.fv || 0);
    if (cost && pin.fv !== null && pin.fv !== undefined && Number(pin.fv) < cost) return `Not enough FV (${pin.fv} of ${cost}).`;
  }
  return '';
}

export const emptyOverlay = (): Overlay => overlaySets(null, null);
