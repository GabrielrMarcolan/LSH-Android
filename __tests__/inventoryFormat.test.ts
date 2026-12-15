import {
  itemTitle, stateText, effectText, rowButtons, initialLoad, canChangeLoad, loadQuestion, donateWorth, inventoryNote, donateResultText,
  resultText, needsQuantity, quantityQuestion, parseQuantity, storageTitle, storageDetails, storageHeading, storageFichas, pickedFicha,
  fichaLabel, useQuestion, donateQuestion,
} from '../src/inventory/format';
import { TOAST_MS, createToastTimer, feedback, toastKey } from '../src/ui/feedback';
import { feedback as legacyFeedback } from '../src/arsenal/format';

const row = (extra: any = {}) => ({ id: 1, name: 'Kit', quantity: 1, equipped: false, kind: 'CONSUMIVEL', kind_label: 'Consumível', ...extra });

describe('row text (PC table)', () => {
  it('title shows the quantity only above one', () => {
    expect(itemTitle(row())).toBe('Kit');
    expect(itemTitle(row({ quantity: 3 }))).toBe('Kit  ×3');
  });
  it('state: equipped, load, retired, life, in the PC order', () => {
    expect(stateText(row())).toBe('');
    expect(stateText(row({ equipped: true, load: 'Denso', active: false, life: '2 uses left' })))
      .toBe('✔ EQUIPPED · loaded: Denso · retired · 2 uses left');
    expect(stateText(row({ life: '1 op left' }))).toBe('1 op left');
  });
  it('effect falls back to text', () => {
    expect(effectText(row({ effect: 'E', text: 'T' }))).toBe('E');
    expect(effectText(row({ text: 'T' }))).toBe('T');
  });
});

describe('which buttons a row has (from the server fields)', () => {
  it('a consumable can be used, not equipped', () => {
    const b = rowButtons(row());
    expect([b.equip, b.use, b.loads, b.donate]).toEqual([false, true, [], false]);
  });
  it('a slotted item equips; equipped offers TAKE OFF', () => {
    expect(rowButtons(row({ kind: 'ARMA', slot: 'arma' }))).toMatchObject({ equip: true, equipLabel: 'EQUIP', use: false });
    expect(rowButtons(row({ kind: 'ARMA', slot: 'arma', equipped: true })).equipLabel).toBe('TAKE OFF');
  });
  it('loads and swap cost come from the spec', () => {
    const r = row({ kind: 'ARMA', slot: 'arma', load: 'Denso', spec: { cargas: [{ nome: 'Leve' }, { nome: 'Denso' }], troca: '2 VIDA' } });
    const b = rowButtons(r);
    expect(b.loads).toEqual(['Leve', 'Denso']);
    expect(b.swapCost).toBe('2 VIDA');
    expect(initialLoad(r, b.loads)).toBe('Denso');
    expect(initialLoad(row(), ['A', 'B'])).toBe('A');
    expect(canChangeLoad(r, 'Denso')).toBe(false);
    expect(canChangeLoad(r, 'Leve')).toBe(true);
    expect(canChangeLoad(r, '')).toBe(false);
    expect(loadQuestion('Rev', 'Leve', '2 VIDA')).toBe('Load Rev with Leve? It costs 2 VIDA now.');
  });
  it('donate needs a research worth', () => {
    expect(rowButtons(row({ research_resources: 3 })).donate).toBe(true);
    expect(rowButtons(row({ research_data: 1 })).donate).toBe(true);
    expect(rowButtons(row({ research_resources: 0, research_data: 0 })).donate).toBe(false);
    expect(donateWorth(row({ research_resources: 3, research_data: 1 }))).toBe('Give it to research: 3 RESOURCES + 1 DATA each');
    expect(donateWorth(row())).toBe('Worth nothing to research (the GM sets it)');
  });
  it('confirm and result texts', () => {
    expect(useQuestion('Kit')).toBe('Use Kit? One unit is spent.');
    expect(donateQuestion('Kit')).toBe('Give Kit to research? It leaves the inventory.');
    expect(donateResultText('Kit', { resources: 3, data: 0, account: 'Ana' })).toBe('Kit given to research: +3 RESOURCES for Ana');
    expect(donateResultText('Kit', { resources: 3, data: 1, account: 'Ana' })).toBe('Kit given to research: +3 RESOURCES +1 DATA for Ana');
    expect(resultText('Ana uses Kit')).toBe('Ana uses Kit');
    expect(resultText(true)).toBe('');
  });
  it('note under the list', () => {
    expect(inventoryNote([], null)).toBe('Empty: the GM gives items (mission loot).');
    expect(inventoryNote([row()], { display_name: 'Ana' })).toBe('Research pays Ana.');
    expect(inventoryNote([row()], null)).toBe('No player account is linked to this ficha: GIVE TO RESEARCH needs one.');
  });
});

describe('quantity input', () => {
  it('asks only for a stack of more than one', () => {
    expect(needsQuantity({ quantity: 1 })).toBe(false);
    expect(needsQuantity({ quantity: 2 })).toBe(true);
    expect(quantityQuestion('Kit', 'take')).toBe('How many Kit to take?');
    expect(quantityQuestion('Kit', '')).toBe('How many Kit?');
  });
  it('accepts whole numbers from 1 to the row quantity', () => {
    expect(parseQuantity('2', 3)).toBe(2);
    expect(parseQuantity(' 3 ', 3)).toBe(3);
    for (const bad of ['', '0', '4', '-1', '1.5', 'a', '1e2', '99999999999']) expect(parseQuantity(bad, 3)).toBeNull();
  });
});

describe('storage lines', () => {
  it('title and details as the PC', () => {
    expect(storageTitle({ id: 1, name: 'Kit', quantity: 2 })).toBe('Kit  ×2');
    expect(storageTitle({ id: 1, name: 'Faca', quantity: 1, equipped: true })).toBe('Faca  (equipped)');
    expect(storageDetails({ id: 1, name: 'Rev', quantity: 1, kind_label: 'Arma', life: '1 use left', state: { carga: 'Denso' } }))
      .toBe('Arma  |  1 use left  |  loaded: Denso');
    expect(storageDetails({ id: 1, name: 'Kit', quantity: 1, kind: 'CONSUMIVEL', added_by: 'Ana' }, true)).toBe('CONSUMIVEL  |  FROM Ana');
    expect(storageDetails({ id: 1, name: 'Kit', quantity: 1, kind: 'X', added_by: 'Ana' }, false)).toBe('X');
    expect(storageHeading('Ana1')).toBe("IN ANA1'S INVENTÁRIO");
  });
  it('fichas to take into: the server list, in its order; null until it arrives', () => {
    const f = storageFichas({ mine: [], shared: [], fichas: [{ id: 1, name: 'A', main: true }, { id: 2, name: 'B', main: false }] })!;
    expect(f.map((x) => x.id)).toEqual([1, 2]);
    // the GM's list (every ficha by name) is kept as is: no re-sorting on the phone
    expect(storageFichas({ mine: [], shared: [], fichas: [{ id: 5, name: 'Ana1', main: false }, { id: 4, name: 'Bia1', main: true }] })!
      .map((x) => x.id)).toEqual([5, 4]);
    expect(storageFichas({ mine: [], shared: [], fichas: [] })).toEqual([]);
    expect(storageFichas({ mine: [], shared: [] })).toBeNull();
    expect(storageFichas(null)).toBeNull();
    expect(fichaLabel(f[0])).toBe('★ A');
    expect(pickedFicha(f, 2)?.id).toBe(2);
    expect(pickedFicha(f, 9)?.id).toBe(1);
    expect(pickedFicha([], null)).toBeNull();
  });
});

describe('feedback and the toast timer', () => {
  it('red wins over green; the arsenal keeps its import', () => {
    expect(feedback('no', 'yes')).toMatchObject({ text: 'no', kind: 'error' });
    expect(feedback('', 'yes')).toMatchObject({ text: 'yes', kind: 'ok' });
    expect(feedback(null, '')).toBeNull();
    expect(legacyFeedback).toBe(feedback);
    expect(toastKey(null)).toBe('');
    expect(toastKey(feedback('same', null, 1))).not.toBe(toastKey(feedback('same', null, 2)));
    expect(toastKey({ text: 'a', kind: 'ok' })).not.toBe(toastKey({ text: 'a', kind: 'error' }));
  });
  it('dismisses after TOAST_MS and a new message restarts the wait', () => {
    jest.useFakeTimers();
    const gone = jest.fn();
    const t = createToastTimer<ReturnType<typeof setTimeout>>(setTimeout, clearTimeout);
    t.restart(gone);
    jest.advanceTimersByTime(TOAST_MS - 1);
    expect(gone).not.toHaveBeenCalled();
    t.restart(gone);
    jest.advanceTimersByTime(TOAST_MS - 1);
    expect(gone).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(gone).toHaveBeenCalledTimes(1);
    t.restart(gone);
    t.cancel();
    jest.advanceTimersByTime(TOAST_MS * 2);
    expect(gone).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });
});
