import { base64Bytes, bgBox, paintBrushes, menuSignature, pinSignature, phaseOf, selectTap, sessionButtons, sessionLabel, wholeOf } from '../src/battle/gm';

describe('gm battle format', () => {
  it('labels a session as the PC selector', () => {
    expect(sessionLabel({ title: 'Docks', status: 'SETUP', battle_round: 0 })).toBe('Docks  //  SETUP');
    expect(sessionLabel({ title: 'Docks', status: 'BATTLE', battle_round: 0 })).toBe('Docks  //  BATTLE  //  ROLLING');
    expect(sessionLabel({ title: 'Docks', status: 'BATTLE', battle_round: 3 })).toBe('Docks  //  BATTLE  //  ROUND 3');
  });

  it('turns the session buttons on by phase, as the PC', () => {
    expect(sessionButtons('SETUP')).toEqual({ start: true, missing: false, next: false, end: false });
    expect(sessionButtons('ROLLING')).toEqual({ start: false, missing: true, next: false, end: true });
    expect(sessionButtons('BATTLE')).toEqual({ start: false, missing: false, next: true, end: true });
    expect(sessionButtons('')).toEqual({ start: false, missing: false, next: false, end: false });
    expect(phaseOf(null)).toBe('');
  });

  it('keeps only the one-tile brushes for PAINT', () => {
    const list = [
      { key: null, label: 'MOVE PINS', tip: '' }, { key: 'WALL', label: 'PAINT WALL', tip: '' }, { key: 'PLACE_DOOR', label: 'PLACE DOOR', tip: '' },
      { key: 'FLOOR', label: 'ERASE TILES', tip: '' }, { key: 'FOG_REVEAL', label: 'REVEAL FOG', tip: '' }, { key: 'FOG_COVER', label: 'COVER WITH FOG', tip: '' },
      { key: 'MUD', label: 'PAINT MUD', tip: '' },
    ];
    expect(paintBrushes(list).map((b) => b.key)).toEqual(['WALL', 'FLOOR', 'MUD']);
  });

  it('pinSignature changes only with the pin row', () => {
    expect(pinSignature({ id: 1, hp: 3 })).toBe(pinSignature({ id: 1, hp: 3 }));
    expect(pinSignature({ id: 1, hp: 3 })).not.toBe(pinSignature({ id: 1, hp: 2 }));
  });

  it('SELECT taps: pin selects, free cell moves the selected pin, a door toggles even with a pin selected', () => {
    const state = { pins: [{ id: 11, grid_x: 2, grid_y: 3 }], session: { tiles: { '1,1': 'DOOR', '5,5': 'DOOR_OPEN' } } };
    expect(selectTap(state, null, 2, 3)).toEqual({ kind: 'select', pin: 11 });
    expect(selectTap(state, 11, 4, 4)).toEqual({ kind: 'move', pin: 11, x: 4, y: 4 });
    expect(selectTap(state, 11, 1, 1)).toEqual({ kind: 'door', x: 1, y: 1 });
    expect(selectTap(state, null, 1, 1)).toEqual({ kind: 'door', x: 1, y: 1 });
    expect(selectTap(state, null, 5, 5)).toEqual({ kind: 'door', x: 5, y: 5 });
    expect(selectTap(state, null, 0, 0)).toEqual({ kind: 'clear' });
  });

  it('sizes the background like the PC: longest side 1800, and measures base64', () => {
    expect(bgBox(900, 600)).toEqual({ width: 900, height: 600 });
    expect(bgBox(3600, 1800)).toEqual({ width: 1800, height: 900 });
    expect(base64Bytes('QQ==')).toBe(1);
    expect(base64Bytes('QUJD')).toBe(3);
    expect(wholeOf(' 12 ')).toBe(12);
    expect(wholeOf('1.5')).toBeNull();
  });
});

describe('menuSignature', () => {
  const pins = (over: object = {}) => [{ id: 1, name: 'Ana', hp: 3, ...over }, { id: 2, name: 'Bia', following: null, carrying: null, carried_by: null }];
  it('changes with other pins, their names, carry / follow fields and the condition types, not with their HP', () => {
    const base = menuSignature({ pins: pins(), condition_types: ['A'] });
    expect(menuSignature({ pins: pins(), condition_types: ['A'] })).toBe(base);
    expect(menuSignature({ pins: pins({ hp: 1 }), condition_types: ['A'] })).toBe(base);
    expect(menuSignature({ pins: [...pins(), { id: 3, name: 'Cy' }], condition_types: ['A'] })).not.toBe(base);
    expect(menuSignature({ pins: pins({ name: 'Ana2' }), condition_types: ['A'] })).not.toBe(base);
    expect(menuSignature({ pins: pins({ following: 2 }), condition_types: ['A'] })).not.toBe(base);
    expect(menuSignature({ pins: pins({ carrying: 2 }), condition_types: ['A'] })).not.toBe(base);
    expect(menuSignature({ pins: pins({ carried_by: 2 }), condition_types: ['A'] })).not.toBe(base);
    expect(menuSignature({ pins: pins(), condition_types: ['A', 'B'] })).not.toBe(base);
    expect(menuSignature(null)).toBe(menuSignature({}));
  });
});
