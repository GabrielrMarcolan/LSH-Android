import {
  attackKeys, attackLabel, cellsPath, conditionTags, fogRuns, hpBar, initials, knownTokens, moveTapAllowed, orderedPins, overlaySets,
  panelButtons, perkBlocked, perkParams, reactionButtons, rollText, tileColor, tokenUri, turnCards, waitingLines,
  moveText, saveText, vitalsLine,
} from '../src/battle/format';
import { CELL, boardLimits, cellAt, fitBoard } from '../src/battle/board';
import { toScreen } from '../src/map/geometry';

const pin = (extra: object = {}) => ({ id: 1, name: 'Raiva Dark', kind: 'PLAYER', own: true, state: 'INTACT', hp: 8, max_hp: 10, sheet_id: 5, conditions: [], ...extra });
const state = (p: any, extra: any = {}) => ({
  session: { phase: 'BATTLE', status: 'BATTLE', turn_pin_id: 1, battle_round: 2, ...extra }, pins: [p], order: [p.id], reactions: [], requests: [],
});

describe('board hit test', () => {
  const view = { scale: 2, tx: 30, ty: 10 };
  it('maps a screen point through the view to the cell under it', () => {
    expect(cellAt({ x: 30 + 1, y: 10 + 1 }, view, 8, 6)).toEqual([0, 0]);
    expect(cellAt({ x: 30 + 2 * CELL * 3 + 5, y: 10 + 2 * CELL * 2 + 5 }, view, 8, 6)).toEqual([3, 2]);
    const c = toScreen({ x: 5 * CELL + CELL / 2, y: 4 * CELL + CELL / 2 }, view);
    expect(cellAt(c, view, 8, 6)).toEqual([5, 4]);
  });
  it('is null off the board (before the first cell, past the last)', () => {
    expect(cellAt({ x: 10, y: 50 }, view, 8, 6)).toBeNull();
    expect(cellAt({ x: 100, y: 5 }, view, 8, 6)).toBeNull();
    expect(cellAt({ x: 30 + 2 * CELL * 8 + 1, y: 20 }, view, 8, 6)).toBeNull();
    expect(cellAt({ x: 30 + 2 * CELL * 8 - 1, y: 20 }, view, 8, 6)).toEqual([7, 0]);
    expect(cellAt({ x: 40, y: 10 + 2 * CELL * 6 }, view, 8, 6)).toBeNull();
  });
  it('fits the whole board in the box, centred, with zoom limits around it', () => {
    const box = { w: 400, h: 300 };
    const v = fitBoard(box, 8, 6);
    expect(v.scale).toBeCloseTo(Math.min(400 / (8 * CELL), 300 / (6 * CELL)));
    expect(cellAt({ x: 200, y: 150 }, v, 8, 6)).not.toBeNull();
    const l = boardLimits(box, 8, 6);
    expect(l.min).toBeCloseTo(v.scale);
    expect(l.max).toBeGreaterThan(l.min);
  });
});

describe('colours, labels and tokens', () => {
  it('paints built-in tiles, the GM terrains and an unknown one in olive', () => {
    expect(tileColor('WALL')).toBe('#3b403b');
    expect(tileColor('LAMA', [{ name: 'LAMA', color: '#123456' }])).toBe('#123456');
    expect(tileColor('???')).toBe('#5f6b3a');
  });
  it('initials, picture mime and the known list', () => {
    expect(initials('Raiva Dark Lord')).toBe('RD');
    expect(initials('')).toBe('?');
    expect(tokenUri('/9j/abc')).toBe('data:image/jpeg;base64,/9j/abc');
    expect(tokenUri('iVBOR')).toBe('data:image/png;base64,iVBOR');
    expect(knownTokens({ 12: { version: 3 }, 5: { version: 1 } })).toBe('5:1,12:3');
  });
  it('shows an HP bar only where the payload has HP (never an enemy)', () => {
    expect(hpBar(pin())).toEqual({ fraction: 0.8, color: '#45db88', text: '8/10' });
    expect(hpBar({ kind: 'ENEMY' })).toBeNull();
    expect(hpBar(pin({ hp: 2 }))?.color).toBe('#ff4d5a');
  });
  it('condition tags: three of three letters, then +N', () => {
    const c = (name: string, rounds?: number) => ({ name, rounds });
    expect(conditionTags({ conditions: [c('Burning', 2), c('Stun'), c('Poison'), c('Fear')] })).toEqual(['Bur·2', 'Stu', 'Poi', '+1']);
  });
});

describe('turn order', () => {
  it('follows the server order and marks who acts now and next', () => {
    const a = pin({ id: 1 }); const b = pin({ id: 2, own: false }); const c = pin({ id: 3, own: false });
    const st = { session: { status: 'BATTLE', turn_pin_id: 2 }, pins: [a, b, c], order: [3, 2, 1] };
    expect(orderedPins(st).map((p) => p.id)).toEqual([3, 2, 1]);
    expect(turnCards(st).map((t) => [t.pin.id, t.current, t.next])).toEqual([[3, false, false], [2, true, false], [1, false, true]]);
  });
});

describe('overlays', () => {
  it('turns the server reach and preview into cell sets', () => {
    const reach = { origin: [1, 1], cells: [[1, 2, 1], [2, 2, 2]], blocked: [[0, 0]], on_turn: true };
    const o = overlaySets(reach, { valid: [[3, 3]], blocked: [[4, 4]], fire: [], aim: [3, 3], shot: { area: [[3, 3], [3, 4]], path: [[2, 3]], swept: [], lasting: [], impact: [3, 3], chain: [[[1, 1], [2, 2]]] } });
    expect([...o.reach.entries()]).toEqual([['1,2', 1], ['2,2', 2]]);
    expect(o.origin).toEqual([1, 1]);
    expect(o.barrier.has('0,0')).toBe(true);
    expect(o.valid.has('3,3')).toBe(true);
    expect(o.area.size).toBe(2);
    expect(o.aim).toEqual([3, 3]);
    expect(o.chain).toEqual([[[1, 1], [2, 2]]]);
    expect(overlaySets(null, null).reach.size).toBe(0);
  });
  it('draws a set of cells as one path and the fog as runs', () => {
    expect(cellsPath(['1,2'], 40)).toBe('M40 80h40v40h-40z');
    expect(fogRuns(4, 2, ['1,0', '0,1', '1,1', '2,1', '3,1'])).toEqual([[0, 0, 1], [2, 0, 2]]);
  });
  it('lets a move tap through inside the reach on the turn, anywhere out of turn (the server decides)', () => {
    const reach = { on_turn: true, cells: [[1, 2, 1]] };
    expect(moveTapAllowed(reach, [1, 2])).toBe(true);
    expect(moveTapAllowed(reach, [5, 5])).toBe(false);
    expect(moveTapAllowed({ on_turn: false, cells: [] }, [5, 5])).toBe(true);
    expect(moveTapAllowed(null, [1, 1])).toBe(false);
  });
});

describe('which buttons the payload shows', () => {
  it('shows MOVE / ATTACK / DASH / AURA / REFORCO / PERK only from the payload fields', () => {
    const p = pin({
      actions: { standard: true, extra: {}, ran: false }, custom_dice: ['Garra'], attacks: { Garra: {} }, aura: { on: true }, reforco: 4,
      attribute_dice: { vigor: '1d20', mente: '1d20' }, move_left: 3,
    });
    const b = panelButtons(state(p), p);
    expect(b).toMatchObject({ move: true, attack: true, dash: true, aura: true, reforco: 4, perk: true, attributes: ['vigor', 'mente'], dice: ['Garra'] });
    const bare = pin({ sheet_id: null });
    expect(panelButtons(state(bare), bare)).toMatchObject({ attack: false, dash: false, aura: null, reforco: 0, perk: false });
  });
  it('hides the live buttons outside the battle, when down, carried, or after running', () => {
    const p = pin({ actions: { standard: true, extra: {}, ran: true }, custom_dice: ['A'] });
    expect(panelButtons(state(p), p).dash).toBe(false);
    expect(panelButtons({ ...state(p), session: { phase: 'ROLLING', status: 'BATTLE' } }, p)).toMatchObject({ move: true, attack: false, perk: false });  // (the PC lets a player place the pin while initiative is rolled)
    const down = pin({ state: 'DEFEATED', custom_dice: ['A'] });
    expect(panelButtons(state(down), down)).toMatchObject({ move: false, attack: false });
    const carried = pin({ carried_by: 9 });
    expect(panelButtons(state(carried), carried).move).toBe(false);
    expect(panelButtons(null, null).move).toBe(false);
  });
  it('lists a SAVE only on my turn and disables it once tried this round', () => {
    const cond = { name: 'Burning', custom: { save: { dados: 'vigor', cd: 12 } }, save_round: 2 };
    const p = pin({ conditions: [cond] });
    expect(panelButtons(state(p), p).saves).toEqual([{ condition: 'Burning', label: 'SAVE Burning (VIGOR ≥ 12)', disabled: true }]);
    expect(panelButtons(state(p, { turn_pin_id: 99 }), p).saves).toEqual([]);
  });
  it('flags an initiative roll that is still waiting', () => {
    const p = pin({ awaiting_roll: true });
    expect(panelButtons(state(p), p).awaitingRoll).toBe(true);
  });
  it('words the vitals and the waiting requests', () => {
    expect(vitalsLine(pin({ fv: 3, max_fv: 5, initiative: null }), 'BATTLE')).toBe('VIDA 8/10 · FV 3/5 · no initiative yet');
    const p = pin();
    const st = { ...state(p), requests: [{ pin_id: 1, kind: 'MOVE', label: 'Move to 3,3', payload: {} }] };
    expect(waitingLines(st, p)).toEqual(['⏳ Move to 3,3 (out of turn) — waiting for the GM']);
  });
  it('lists the attacks with what they roll', () => {
    const p = pin({ custom_dice: ['Garra'], attacks: { Garra: {}, Fogo: {} }, dice_info: { Garra: { acerto: '1d20+3', dano: '2d6' } }, fv_costs: { Garra: 2 } });
    expect(attackKeys(p)).toEqual(['Garra', 'Fogo']);
    expect(attackLabel(p, 'Garra')).toBe('⌖ Garra  ·  ACERTO 1d20+3 · DANO 2d6 · -2 FV');
  });
});

describe('reactions', () => {
  it('builds the buttons from the server options and refuses what the server said is spent', () => {
    const item = { options: { ESQUIVA: { value: 9 }, BLOQUEIO: { value: 7 }, CONTRA: { value: 8 } }, counter_dice: ['Garra'], spent: '' };
    const b = reactionButtons(item);
    expect(b.map((x) => x.label)).toEqual(['💨 ESQUIVA 9 (12)', '🛡 BLOQUEIO 7 (10)', '🔁 CONTRA-ATAQUE 8', '😶 NO REACTION']);
    expect(b.every((x) => !x.disabled)).toBe(true);
    const spent = reactionButtons({ ...item, spent: 'Already reacted this round: only NO REACTION is left.', counter_dice: [] });
    expect(spent.map((x) => x.disabled)).toEqual([true, true, true, false]);
    expect(reactionButtons({ ...item, counter_dice: [] })[2].disabled).toBe(true);
  });
  it('shows "?" where the server sent no option value (no invented numbers)', () => {
    const labels = reactionButtons({ options: {}, counter_dice: ['Garra'], spent: '' }).map((x) => x.label);
    expect(labels).toEqual(['💨 ESQUIVA ? (?)', '🛡 BLOQUEIO ? (?)', '🔁 CONTRA-ATAQUE ?', '😶 NO REACTION']);
  });
});

describe('result texts', () => {
  it('words a plain roll and an attack that waits for the reaction', () => {
    expect(rollText({ label: 'VIGOR', expr: '1d20', modo: 'normal', details: [14], total: 14 })).toBe('🎲 VIGOR (1d20, normal): 14 → 14');
    const hit = rollText({ label: 'Garra', expr: '2d6', modo: 'n', details: [], total: null, target: 'Thug', pending: true, acerto_roll: { total: 17, expr: '1d20+3', details: [14] } });
    expect(hit).toContain('🎯 ACERTO 17 (1d20+3: 14)');
    expect(hit).toContain('⏳ attack on Thug sent to the GM');
    expect(rollText({ label: 'Garra', expr: '2d6', modo: 'n', details: [3, 4], total: 7, target: 'Thug' })).toContain('💥 7 damage to Thug');
  });
  it('words move, save and out-of-turn answers', () => {
    expect(moveText({ pending: true })).toBe('SENT TO THE GM');
    expect(moveText({})).toBe('MOVED');
    expect(saveText('Burning', [true, 15, 12])).toBe('SAVE vs Burning // PASSED — it ended');
    expect(saveText('Burning', [false, 3, 12])).toBe('SAVE vs Burning // FAILED');
  });
});

describe('perks', () => {
  it('asks only what the perk needs, and says why it cannot be used', () => {
    const direct = { key: 'k', direct: true, spec: { alvo: 'ALIADO_ADJ', quantia: [1, 4], escolhas: ['A', 'B'], acao: 'padrao', fv: 2 } };
    const params = perkParams(direct);
    expect(params.target).toBe('AN ALLY NEXT TO YOU');
    expect(params.amount).toEqual([1, 4]);
    expect(params.choices?.map((c) => c.value)).toEqual(['A', 'B']);
    expect(params.note).toBeNull();
    expect(params.button).toBe('✨ USE IT');
    expect(perkBlocked(direct, pin({ actions: { standard: false }, fv: 5 }))).toBe('Your standard action is already used this turn.');
    expect(perkBlocked(direct, pin({ actions: { standard: true }, fv: 1 }))).toBe('Not enough FV (1 of 2).');
    expect(perkBlocked(direct, pin({ actions: { standard: true }, fv: 5 }))).toBe('');
    const ask = { key: 'q', test: ['vigor', 'mente'], test_bonus: 3, left: 0, limit: '1x per battle' };
    expect(perkParams(ask).button).toBe('ASK THE GM');
    expect(perkParams(ask).choices?.map((c) => c.label)).toEqual(['VIGOR', 'MENTE']);
    expect(perkBlocked(ask, pin())).toBe('');
    expect(perkBlocked({ key: 'z', left: 0, limit: '1x per battle' }, pin())).toBe('Already used (1x per battle).');
    expect(perkBlocked({ key: 'r', reaction: true }, pin())).toContain('REACT! box');
  });
});
