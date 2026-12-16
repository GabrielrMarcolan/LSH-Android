import { displayLabel, meterColor, meterFraction } from '../src/ui/look';
import { colors } from '../src/theme';

describe('displayLabel', () => {
  it.each([
    ['SIGN OUT', 'Sign out'],
    ['OPEN GM AREA', 'Open GM area'],
    ['ROLL HP', 'Roll HP'],
    ['Kael Voss', 'Kael Voss'],
    ['', ''],
    ['BACK', 'Back'],
    ['123', '123'],
    ['❤ VIDA', '❤ Vida'],
    ['★ PRINCIPAL', '★ Principal'],
    ['🖼 PIN PICTURE', '🖼 PIN picture'],
    ['SIGN OUT (FORGET ACCOUNT)', 'Sign out (forget account)'],
    ['ARSENAL & RECURSOS', 'Arsenal & recursos'],
    ['ESQUADRÕES', 'Esquadrões'],
    ['AÇÃO É ÓTIMA', 'Ação é ótima'],
    ['D&D SYSTEM', 'D&D system'],
    ['FV', 'FV'],
    ['ROLL FV', 'Roll FV'],
  ])('%s -> %s', (a, b) => expect(displayLabel(a)).toBe(b));
});

describe('meterFraction', () => {
  it('clamps and guards', () => {
    expect(meterFraction(32, 40)).toBe(0.8);
    expect(meterFraction(50, 40)).toBe(1);
    expect(meterFraction(-3, 40)).toBe(0);
    expect(meterFraction(5, 0)).toBe(0);
    expect(meterFraction(5, undefined)).toBe(0);
    expect(meterFraction('5', 10)).toBe(0);
    expect(meterFraction(NaN, 10)).toBe(0);
  });
});

describe('meterColor', () => {
  it('picks by fraction', () => {
    expect(meterColor(0.8)).toBe(colors.accent);
    expect(meterColor(0.3)).toBe(colors.warning);
    expect(meterColor(0.1)).toBe(colors.error);
  });
});
