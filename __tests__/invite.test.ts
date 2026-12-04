import { decodePhoneInvite } from '../src/api/invite';
import { messages } from '../src/api/messages';

export const FIXTURE_CODE = 'LSHM1-PDNKW-VRKKO-ZDFVC-RZJJ3-EUXSJ-UWU4V-CIJFK-QQSJN-FZEVL-USRFI-DIVZP-GS6KB-MA6Z5-FALMQ-M2MGV-FDCTR-GKIJX-ILECW-WWI2D-AUBTW-QYAIY-RDEA3-AMCQ3-LIBFS-ZQWPI-QHCJK-YTUSQ-FJJLK-MJTGA-Y5EU2-KA5WH-E4VVU-IRFLK-ABCFI-YZ6';

const expected = {
  name: 'Mesa de Teste', system: 'motus', gameId: '0f1e2d3c',
  hosts: ['100.101.102.103', '192.168.0.10'], port: 5460,
  fingerprint: Array(32).fill('AB').join(':'),
};

describe('decodePhoneInvite', () => {
  it('decodes the fixture code', () => {
    expect(decodePhoneInvite(FIXTURE_CODE)).toEqual(expected);
  });

  it('decodes a chat-pasted variant', () => {
    const pasted = 'Here is the code:\n```\n' + FIXTURE_CODE.toLowerCase().replace(/-/g, ' - ') + '\n```';
    expect(decodePhoneInvite(pasted)).toEqual(expected);
  });

  it('says it is a PC code for an LSH1- code', () => {
    expect(() => decodePhoneInvite('LSH1-ABCDE-FGHIJ-KLMNO')).toThrow(messages.pcCode);
  });

  it('says damaged for a truncated code', () => {
    expect(() => decodePhoneInvite(FIXTURE_CODE.slice(0, 60))).toThrow(messages.damaged);
  });

  it('says damaged for empty text, bare prefix and junk', () => {
    expect(() => decodePhoneInvite('')).toThrow(messages.damaged);
    expect(() => decodePhoneInvite('LSHM1')).toThrow(messages.damaged);
    expect(() => decodePhoneInvite('hello world')).toThrow(messages.damaged);
  });
});
