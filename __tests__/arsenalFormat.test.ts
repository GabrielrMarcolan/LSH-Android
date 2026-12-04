import {
  roman, priceText, moneyLine, detailLine, cartDetail, cartTotalLine, balanceLine, buyQuestion, buyResultText,
  historyLine, standardStatus, applyStandardText, saveStandardText, slotsLine, buyForOptions, feedback,
} from '../src/arsenal/format';

const item = (extra: any = {}) => ({
  id: 1, name: 'Badge', category: 'COMBATE', required_grade: 'RECRUTA', durability_ops: 0, uses: 0, tier: 2, active: true,
  locked: '', over_budget: false, tier_used: 0, tier_cap: null, ...extra,
});

describe('roman', () => {
  it('uses the PC numerals and falls back to the number', () => {
    expect([1, 2, 3, 4, 5].map(roman)).toEqual(['I', 'II', 'III', 'IV', 'V']);
    expect(roman(7)).toBe('7');
  });
});

describe('priceText / moneyLine', () => {
  it('prices like the PC: R n · D n, FREE when both are zero', () => {
    expect(priceText(18, 2)).toBe('R 18 · D 2');
    expect(priceText(18, 0)).toBe('R 18');
    expect(priceText(0, 3)).toBe('D 3');
    expect(priceText(0, 0)).toBe('FREE');
    expect(priceText(undefined, null)).toBe('FREE');
  });
  it('money words: both balances always, in words', () => {
    expect(moneyLine(100, 0)).toBe('RESOURCES 100 · DATA 0');
  });
  it('the header line', () => {
    expect(balanceLine('SARGENTO', 5, 6)).toBe('CREDIT GRADE: SARGENTO · RESOURCES 5 · DATA 6');
  });
});

describe('detailLine', () => {
  it('permanent plain item', () => {
    expect(detailLine(item(), false)).toBe('COMBATE  ·  GRADE RECRUTA  ·  PERMANENT');
  });
  it('lasting, uses, tier slots, inactive, locked, over budget, in PC order', () => {
    expect(detailLine(item({ durability_ops: 1, uses: 1, tier_cap: 3, tier_used: 2 }), false))
      .toBe('COMBATE  ·  GRADE RECRUTA  ·  LASTS 1 OPERATION  ·  1 USE  ·  YOU HAVE 2/3 OF TIER II');
    expect(detailLine(item({ durability_ops: 3, uses: 2, active: false, locked: 'NEEDS GRADE CABO', over_budget: true }), false))
      .toBe('COMBATE  ·  GRADE RECRUTA  ·  LASTS 3 OPERATIONS  ·  2 USES  ·  INACTIVE  ·  LOCKED: NEEDS GRADE CABO  ·  MORE THAN YOU HAVE');
  });
  it('tier_cap 0 still shows (only null hides it); category defaults to UTILIDADES', () => {
    expect(detailLine(item({ tier_cap: 0, category: undefined }), false)).toContain('UTILIDADES');
    expect(detailLine(item({ tier_cap: 0 }), false)).toContain('YOU HAVE 0/0 OF TIER II');
  });
});

describe('cart', () => {
  it('row details, with quantity and no longer sold', () => {
    expect(cartDetail({ name: 'x', category: 'COMBATE', resource_cost: 5, data_cost: 0, durability_ops: 0, quantity: 2, active: 0 }))
      .toBe('COMBATE  ·  R 5 EACH  ·  PERMANENT  ·  NO LONGER SOLD');
    expect(cartDetail({ name: 'x', resource_cost: 0, data_cost: 0, durability_ops: 2, quantity: 1, active: 1 }))
      .toBe('UTILIDADES  ·  FREE EACH  ·  LASTS 2 OPERATIONS');
  });
  it('total line shows the server totals and the balances', () => {
    expect(cartTotalLine({ resources: 15, data: 2 }, 100, 20)).toBe('TOTAL  RESOURCES 15 · DATA 2  ·  you have 100 · 20');
    expect(cartTotalLine({ resources: 0, data: 0 }, 1, 1, true)).toBe('THE CART IS EMPTY: ADD items from the arsenal.');
  });
  it('buy question and result', () => {
    expect(buyQuestion({ resources: 15, data: 2 }, "Ana's INVENTÁRIO")).toBe("Pay (R 15 · D 2) and put everything in Ana's INVENTÁRIO?\n\nThe cart empties.");
    expect(buyResultText({ items: ['A', 'B'], resources: 15, data: 0, where: 'your STORAGE', sheet: null }))
      .toBe('BOUGHT (R 15) → your STORAGE: A, B');
  });
});

describe('standard loadout', () => {
  it('status, with and without a preset', () => {
    expect(standardStatus([], { resources: 0, data: 0 })).toBe('NO STANDARD LOADOUT SAVED');
    expect(standardStatus([{ name: 'A', quantity: 2 }, { name: 'B', quantity: 1 }], { resources: 9, data: 0 }))
      .toBe('STANDARD LOADOUT: 3 ITEM(S) · R 9 FOR ALL OF IT: A ×2, B');
  });
  it('messages', () => {
    expect(saveStandardText(4)).toBe('STANDARD LOADOUT SAVED // 4 ITEM TYPE(S)');
    expect(applyStandardText({ added: 2, owned: 1, skipped: ['No longer sold: X'] }))
      .toBe('STANDARD LOADOUT IN THE CART: 2 ITEM(S) (1 carried or in the cart already) // LEFT OUT: No longer sold: X. BUY pays for it.');
    expect(applyStandardText({ added: 0, owned: 0, skipped: [] })).toBe('NOTHING MISSING FROM THE STANDARD LOADOUT. BUY pays for it.');
  });
  it('slots by tier from the server limits', () => {
    expect(slotsLine({ grade: 'CABO', caps: { '1': 4, '2': 0, '3': 0 }, used: { '1': 1 } }, false))
      .toBe('YOU CARRY + CART, BY TIER (CABO): RAMIFICAÇÃO I: 1/4');
    expect(slotsLine({ grade: 'CABO', caps: {}, used: {} }, false)).toBe('NO TIER LIMITS FOR CABO');
    expect(slotsLine({ grade: 'CABO', caps: { '1': 4 }, used: {} }, true)).toBe('');
  });
});

describe('history and BUY FOR', () => {
  it('history line', () => {
    expect(historyLine({ reason: 'Arsenal: x', amount: -15, currency: 'RESOURCES', created_at: '2026-12-04T10:20:30' }))
      .toBe('-15 RESOURCES · Arsenal: x · 2026-12-04 10:20');
    expect(historyLine({ reason: 'Gift', amount: 5, currency: 'DATA', created_at: '' })).toBe('+5 DATA · Gift');
  });
  it('buy for keeps the server order, then the storage', () => {
    expect(buyForOptions([{ id: 2, name: 'Ana', main: true }, { id: 3, name: 'Bo', main: false }])).toEqual([
      { id: 2, label: "★ Ana's INVENTÁRIO" }, { id: 3, label: "Bo's INVENTÁRIO" }, { id: 0, label: 'MY STORAGE' },
    ]);
  });
});

describe('feedback', () => {
  it('shows the refusal first, then the result, else nothing', () => {
    expect(feedback('No.', 'BOUGHT')).toEqual({ text: 'No.', kind: 'error' });
    expect(feedback(null, 'BOUGHT')).toEqual({ text: 'BOUGHT', kind: 'ok' });
    expect(feedback('', '')).toBeNull();
    expect(feedback(undefined, null)).toBeNull();
  });
});
