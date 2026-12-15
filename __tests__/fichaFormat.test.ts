import {
  refusalAlert,
  barFraction, deleteQuestion, explainLines, linkHint, ownerLine, pinBox, pinTooBig, rollLine, rollKey, sheetLine, visibleDice, PIN_MAX_B64,
} from '../src/ficha/format';

const sheet = (extra: any = {}, data: any = {}) => ({
  id: 1, name: 'Kira', owner_discord_id: '123', owner_name: 'Ana', version: 1, updated_at: 'x', updated_by: 'APP:ana',
  data: { vida: 20, vida_atual: 15, forca_vontade: 10, forca_vontade_atual: 4, atributos: {}, poderes: {}, dados: {}, ...data },
  rules: {}, ...extra,
});

describe('refusalAlert', () => {
  it('only the screen on top says the refusal', () => {
    expect(refusalAlert(true, 'Not yours.')).toBe('Not yours.');
    expect(refusalAlert(false, 'Not yours.')).toBeNull();
    expect(refusalAlert(true, null)).toBe('That ficha is no longer available.');
    expect(refusalAlert(true, '')).toBe('That ficha is no longer available.');
  });
});

describe('sheetLine', () => {
  test('player: name, star, vitals', () => {
    expect(sheetLine(sheet({}, { principal: true }) as any, false)).toEqual({ title: 'Kira ★', stats: '❤ 15/20   💡 4/10', down: false });
  });
  test('GM sees the owner name after //', () => {
    expect(sheetLine(sheet() as any, true).title).toBe('Kira  //  Ana');
    expect(sheetLine(sheet({ owner_name: '' }) as any, true).title).toBe('Kira');
  });
  test('VIDA at 0 or below is down (red)', () => {
    expect(sheetLine(sheet({}, { vida_atual: 0 }) as any, false).down).toBe(true);
    expect(sheetLine(sheet({}, { vida_atual: -3 }) as any, false).down).toBe(true);
  });
});

describe('rollLine', () => {
  test('PC format', () => {
    expect(rollLine({ name: 'Kira', label: 'VIGOR', expr: '3d20', modo: 'qualitativo', details: ['12', '5'] as any, total: 12, text: '' }))
      .toBe('🎲 Kira — VIGOR (3d20, qualitativo): 12, 5 → 12');
  });
  test('details as text', () => {
    expect(rollLine({ name: 'K', label: 'x', expr: '1d6', modo: 'quantitativo', details: '4' as any, total: 4, text: '' })).toBe('🎲 K — x (1d6, quantitativo): 4 → 4');
  });
});

describe('explainLines', () => {
  test('empty', () => { expect(explainLines(null)).toEqual([]); expect(explainLines({})).toEqual([]); });
  test('rows, punch, perks, items, conditions', () => {
    const lines = explainLines({
      rows: [{ what: '❤ VIDA max', total: 30, parts: ['30 base', '+2 Perk'] }, { what: '🎲 MENTE', total: '', parts: ['(MENTE 1 + 1)d20'] }],
      punch: 'Punch 1d4', perks: [['Tough', 'more life']], items: [['Sword', '+1']], conditions: ['SANGRANDO (2 rd)'],
    });
    expect(lines).toEqual([
      { kind: 'row', text: '❤ VIDA max 30 = 30 base  +2 Perk' },
      { kind: 'row', text: '🎲 MENTE = (MENTE 1 + 1)d20' },
      { kind: 'text', text: 'Punch 1d4' },
      { kind: 'head', text: '🔬 PERKS' }, { kind: 'bullet', text: 'Tough — more life' },
      { kind: 'head', text: '🎒 EQUIPPED' }, { kind: 'bullet', text: 'Sword — +1' },
      { kind: 'head', text: '⚔ IN THE BATTLE NOW' }, { kind: 'condition', text: 'SANGRANDO (2 rd)' },
    ]);
  });
  test('research note only when there is no research', () => {
    expect(explainLines({ research: 'x' })).toEqual([]);
    expect(explainLines({ rows: [] }).map((l) => l.kind)).toEqual(['note']);
  });
});

describe('linkHint', () => {
  test('texts', () => {
    expect(linkHint(false)).toMatch(/^Your Discord is not linked yet: LINK DISCORD gives you a code/);
    expect(linkHint(true)).toMatch(/^GM: you see every ficha\./);
    expect(linkHint(false) + linkHint(true)).not.toMatch(/PREFERENCES/);
  });
});

describe('owner line, delete, bars, dice', () => {
  test('ownerLine', () => {
    expect(ownerLine(sheet() as any)).toBe('Discord owner: 123 (Ana)   ·   last change: LSH app // ana');
    expect(ownerLine(sheet({ owner_discord_id: null, owner_name: '', updated_by: '' }) as any)).toBe('Discord owner: no Discord owner   ·   last change: -');
  });
  test('deleteQuestion', () => {
    expect(deleteQuestion('Kira', true)).toBe('Delete Kira? Discord loses it too.');
    expect(deleteQuestion('Kira', false)).toBe('Ask the GM to delete Kira?');
  });
  test('barFraction clamps', () => {
    expect(barFraction(5, 10)).toBe(0.5);
    expect(barFraction(-2, 10)).toBe(0);
    expect(barFraction(20, 10)).toBe(1);
    expect(barFraction(1, 0)).toBe(0);
  });
  test('visibleDice hides item attacks, rollKey uses underscores', () => {
    const custom = { a: { expr: '1d6' }, b: { expr: '1d4', item: 5 }, c: { expr: '1d8', padrao: true }, 'x y': { expr: '2d4' } };
    expect(visibleDice(custom).map((d) => d.name)).toEqual(['a', 'x y']);
    expect(rollKey('x y')).toBe('x_y');
  });
});

describe('pin picture', () => {
  test('fits 256x256 and never grows', () => {
    expect(pinBox(1024, 512)).toEqual({ width: 256, height: 128 });
    expect(pinBox(100, 80)).toEqual({ width: 100, height: 80 });
  });
  test('size limit 400_000 base64 chars', () => {
    expect(PIN_MAX_B64).toBe(400000);
    expect(pinTooBig('a'.repeat(400000))).toBe(false);
    expect(pinTooBig('a'.repeat(400001))).toBe(true);
  });
});
