import {
  attributeRange, collectChanges, formFromSheet, isDirty, newDie, savedToast, stepValue, requestKind, requestRow, newSheetNote, decidedLine, shouldReload, hasDuplicateDice, dieKey,
  type EditForm,
} from '../src/ficha/edit';
import type { Sheet } from '../src/api/sheets';

const advanced = {
  ataque: { dano: '1d8', alcance: 2 }, custo_fv: '2', acerto: '1d20+VIGOR', categoria: 'arma',
  condicao: { nome: 'ENVENENADO', rodadas: 2 }, si_mesmo: 'area',
};
function makeSheet(over: Record<string, any> = {}): Sheet {
  return {
    id: 3, name: 'Kira', owner_discord_id: '1', version: 1, updated_at: 'x', updated_by: 'GM', editable: true,
    rules: { attribute_caps: { vigor: 5, tecnica: 5, mente: 5, nucleo: 5 }, power_per_type: 3 },
    data: {
      vida: 10, vida_atual: 10, forca_vontade: 5, forca_vontade_atual: 5,
      atributos: { vigor: 2, tecnica: 1, mente: 3, nucleo: 7 },
      poderes: { emissor: 1, intensificador: 0, manipulador: 0, acumulador: 0 },
      dados: {
        vigor: { modo: 'qualitativo', expr: '1d6' }, tecnica: { modo: 'quantitativo' }, mente: {}, nucleo: { modo: 'qualitativo' },
        custom: {
          soco: { expr: '1d6', modo: 'quantitativo' },
          faca_veneno: { expr: '1d8+2', modo: 'quantitativo', ...advanced },
          espada: { expr: '1d10', modo: 'quantitativo', item: 'Espada', ataque: { dano: '1d10' } },
          velho: { expr: '1d4', modo: 'quantitativo', padrao: true },
        },
      },
      equipamentos: { cabeca: 'Capacete', torso: null, apetrechos: ['Corda'] },
      movimento_bonus: 1, resistencia: { fisico: 2, arma: 0, poder: 0 },
      ...(over.data ?? {}),
    },
    ...Object.fromEntries(Object.entries(over).filter(([k]) => k !== 'data')),
  } as Sheet;
}

describe('collectChanges', () => {
  it('sends nothing when nothing changed', () => {
    const s = makeSheet();
    expect(collectChanges(s, formFromSheet(s), true)).toEqual({});
    expect(isDirty(s, formFromSheet(s), true)).toBe(false);
  });

  it('sends only the section that changed', () => {
    const s = makeSheet();
    const f = formFromSheet(s);
    f.attributes.vigor = 3;
    expect(collectChanges(s, f)).toEqual({ attributes: { vigor: 3, tecnica: 1, mente: 3, nucleo: 7 } });
    const g = formFromSheet(s);
    g.modes.mente = 'quantitativo';
    g.powers.emissor = 2;
    const c = collectChanges(s, g);
    expect(Object.keys(c).sort()).toEqual(['modes', 'powers']);
    expect(c.modes?.mente).toBe('quantitativo');
    expect(c.powers?.emissor).toBe(2);
  });

  it('keeps the advanced fields of an edited die and drops equipped items from the form', () => {
    const s = makeSheet();
    const f = formFromSheet(s);
    expect(f.dice.map((d) => d.name)).toEqual(['soco', 'faca_veneno']);
    f.dice[1].expr = '2d8';
    const c = collectChanges(s, f);
    expect(c.custom_dice).toEqual({
      soco: { expr: '1d6', modo: 'quantitativo', ataque: null },
      faca_veneno: { expr: '2d8', modo: 'quantitativo', ...advanced },
    });
  });

  it('a renamed die keeps its advanced fields; spaces become underscores', () => {
    const s = makeSheet();
    const f = formFromSheet(s);
    f.dice[1].name = 'faca boa';
    expect(collectChanges(s, f).custom_dice).toEqual({
      soco: { expr: '1d6', modo: 'quantitativo', ataque: null },
      faca_boa: { expr: '1d8+2', modo: 'quantitativo', ...advanced },
    });
  });

  it('a removed die disappears; empty name or expression rows are skipped', () => {
    const s = makeSheet();
    const f = formFromSheet(s);
    f.dice.splice(0, 1);
    f.dice.push({ origin: null, name: '', expr: '1d6', modo: 'quantitativo' });
    f.dice.push({ origin: null, name: 'x', expr: '  ', modo: 'quantitativo' });
    expect(collectChanges(s, f).custom_dice).toEqual({ faca_veneno: { expr: '1d8+2', modo: 'quantitativo', ...advanced } });
  });

  it('a new die has no advanced fields; mode change counts', () => {
    const s = makeSheet();
    const f = formFromSheet(s);
    f.dice.push({ ...newDie(), name: 'golpe', expr: ' 2d4 ' });
    f.dice[0].modo = 'qualitativo';
    expect(collectChanges(s, f).custom_dice).toEqual({
      soco: { expr: '1d6', modo: 'qualitativo', ataque: null },
      faca_veneno: { expr: '1d8+2', modo: 'quantitativo', ...advanced },
      golpe: { expr: '2d4', modo: 'quantitativo', ataque: null },
    });
  });

  it('a renamed die keeps its attack shape in the request body (always sent explicitly)', () => {
    const shape = { tipo: 'LINHA', alcance: 5, largura: 3 };
    const s = makeSheet();
    s.data.dados.custom.faca_veneno.ataque = shape;
    const f = formFromSheet(s);
    expect(f.dice[1].ataque).toEqual(shape);
    f.dice[1].name = 'faca boa';
    const body = collectChanges(s, f).custom_dice!;
    expect(body.faca_boa.ataque).toEqual(shape);
    expect(body.soco).toHaveProperty('ataque', null);
    f.dice[1].ataque = null; // ATTACK OFF
    expect(collectChanges(s, f).custom_dice!.faca_boa.ataque).toBeNull();
  });

  it('GM-only sections only when admin and changed', () => {
    const s = makeSheet();
    const f = formFromSheet(s);
    f.movement_bonus = 3;
    f.resistance.arma = 2;
    f.equipment.torso = 'Colete';
    f.equipment.apetrecho2 = 'Gancho';
    expect(collectChanges(s, f, false)).toEqual({});
    const c = collectChanges(s, f, true);
    expect(c.movement_bonus).toBe(3);
    expect(c.resistance).toEqual({ fisico: 2, arma: 2, poder: 0 });
    expect(c.equipment).toEqual({
      cabeca: 'Capacete', torso: 'Colete', pernas: '', botas: '', luvas: '', arma: '', apetrechos: ['Corda', 'Gancho'],
    });
    const g = formFromSheet(s);
    expect(collectChanges(s, g, true)).toEqual({});
  });
});

describe('ranges and wording', () => {
  it('an attribute may stay above the cap but never be raised past it', () => {
    expect(attributeRange(5, 2)).toEqual({ min: 0, max: 5 });
    expect(attributeRange(5, 7)).toEqual({ min: 0, max: 7 });
    expect(stepValue(5, 1, { min: 0, max: 5 })).toBe(5);
    expect(stepValue(7, -1, attributeRange(5, 7))).toBe(6);
    expect(stepValue(7, 1, attributeRange(5, 7))).toBe(7);
    expect(stepValue(0, -1, { min: 0, max: 5 })).toBe(0);
    expect(stepValue(4, 1, undefined)).toBe(5);
  });

  it('the saved toast follows the PC', () => {
    expect(savedToast({ pending: true, summary: 'VIGOR 2 -> 3' })).toBe('📨 SENT TO THE GM // VIGOR 2 -> 3');
    expect(savedToast({ pending: false })).toBe('Nothing changed');
    expect(savedToast({})).toBe('Nothing changed');
    expect(savedToast(null)).toBe('Saved');
  });

  it('request rows', () => {
    expect(requestKind('EDIT')).toBe('change');
    expect(requestKind('CREATE')).toBe('new ficha');
    expect(requestKind('DELETE')).toBe('delete');
    expect(requestKind('X')).toBe('X');
    const row = requestRow({ id: 1, requester_name: 'Ana', sheet_name: 'Kira', kind: 'EDIT', summary: 'VIGOR 3', created_at: '' } as any);
    expect(row.who).toBe('Ana');
    expect(row.ficha).toBe('Kira');
    expect(row.what).toBe('change');
    expect(row.summary).toBe('VIGOR 3');
    expect(requestRow({ id: 2 } as any).who).toBe('?');
  });
});

it('new ficha note and decided lines follow the PC', () => {
  expect(newSheetNote(5)).toBe('Atributos de 0 a 5 · VIDA = 10 + 10 × VIGOR · FV = 10 + 10 × MENTE\n'
    + 'MOVIMENTO = 3 + (VIGOR + TÉCNICA) / 2 · NÚCLEO dá os pontos de poder');
  expect(decidedLine({ status: 'ACCEPTED', requester_name: 'Ana', sheet_name: 'Kira', summary: 'VIGOR 3', note: 'ok' } as any))
    .toBe('✔ Ana // Kira: VIGOR 3  — “ok”');
  expect(decidedLine({ status: 'DENIED', requester_name: '', sheet_name: 'Kira', summary: 's' } as any)).toBe('✖ ? // Kira: s');
});

it('reloads the form only when it is clean and the version moved', () => {
  expect(shouldReload(false, 1, 2)).toBe(true);
  expect(shouldReload(true, 1, 2)).toBe(false);
  expect(shouldReload(false, 2, 2)).toBe(false);
  expect(shouldReload(false, undefined, 2)).toBe(false);
});

it('die names: cut to 30 characters, duplicates detected', () => {
  expect(dieKey(' ' + 'a'.repeat(40))).toBe('a'.repeat(30));
  const mk = (name: string, expr = '1d6') => ({ origin: null, name, expr, modo: 'quantitativo' });
  expect(hasDuplicateDice([mk('a b'), mk('a_b')])).toBe(true);
  expect(hasDuplicateDice([mk('a'.repeat(31)), mk('a'.repeat(30) + 'z')])).toBe(true);
  expect(hasDuplicateDice([mk('a'), mk('b')])).toBe(false);
  expect(hasDuplicateDice([mk('a'), mk('a', ' ')])).toBe(false);
  const s = makeSheet();
  const f = formFromSheet(s);
  f.dice[0].name = 'n'.repeat(35);
  expect(Object.keys(collectChanges(s, f).custom_dice!)).toContain('n'.repeat(30));
  expect(newDie().uid).not.toBe(newDie().uid);
});

it('EditForm type is exported', () => {
  const f: EditForm | null = null;
  expect(f).toBeNull();
});
