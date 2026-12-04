/**
 * 0.1.1: every scanned invite said "damaged or incomplete" on the phone.
 *
 * The phone bundle (Metro) takes pako's ES build (dist/pako.mjs): named exports only, no
 * default. `import pako from 'pako'` was then undefined and `pako.inflate` threw inside the
 * try, which reports "damaged". Jest takes pako's CommonJS build, where the default import
 * works, so the other tests passed. Here pako is loaded the way the phone bundle sees it.
 */
jest.mock('pako', () => {
  const actual = jest.requireActual('pako');
  return { __esModule: true, inflate: actual.inflate };       // (what dist/pako.mjs exports: no default)
});

import { decodePhoneInvite } from '../src/api/invite';

// (the same code as invite.test.ts; importing it from there would run that file's tests again)
const FIXTURE_CODE = 'LSHM1-PDNKW-VRKKO-ZDFVC-RZJJ3-EUXSJ-UWU4V-CIJFK-QQSJN-FZEVL-USRFI-DIVZP-GS6KB-MA6Z5-FALMQ-M2MGV-FDCTR-GKIJX-ILECW-WWI2D-AUBTW-QYAIY-RDEA3-AMCQ3-LIBFS-ZQWPI-QHCJK-YTUSQ-FJJLK-MJTGA-Y5EU2-KA5WH-E4VVU-IRFLK-ABCFI-YZ6';

// The invite the GM's PC showed when the phone said "damaged" (dev game "test", 2026-12-04).
const REAL_CODE =
  'LSHM1-PDNBL-DB3BL-BTAEA-F56ZL-KMFLZ-7VPGO-SJOYX-BCUWY-LBHCU-E5QJE-JXF56-I6CFI-CN6MS-47AJL-LIE7I-NTDUT-' +
  'CQOR3-V35SX-LPTWO-ZNXRJ-GZ67T-QHM44-CYRSZ-Z5ZZY-F6F5H-TOMLV-5RD3V-ETGD4-BAYWG-MCE6D-2FN6B-LRQEK-WZPKS-' +
  'IY4EN-H5AHS-FIMCC-KIZGJ-QEWCB-BHLBA-U3CAV-EZB7U-DESIA-FCNDY-2GFLB-I4ZZH-HRTMI-O25MG-QTJIL-CXA5F-3YPGZ-7C7AI';

describe('decodePhoneInvite with the phone bundle\'s pako', () => {
  it('decodes the fixture code', () => {
    expect(decodePhoneInvite(FIXTURE_CODE).name).toBe('Mesa de Teste');
  });

  it("decodes the code the GM's PC really showed", () => {
    const invite = decodePhoneInvite(REAL_CODE);
    expect(invite.port).toBe(5470);
    expect(invite.hosts).toEqual(['100.70.152.76']);
  });

  it('decodes without TextDecoder (and keeps accents)', () => {
    const saved = (globalThis as any).TextDecoder;
    (globalThis as any).TextDecoder = undefined;
    try {
      expect(decodePhoneInvite(FIXTURE_CODE).name).toBe('Mesa de Teste');
      expect(decodePhoneInvite(REAL_CODE).port).toBe(5470);
    } finally {
      (globalThis as any).TextDecoder = saved;
    }
  });
});
