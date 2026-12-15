jest.mock('../src/native/link');
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
import * as link from '../src/native/link';
import { useSession } from '../src/store/session';
import { useDiscord } from '../src/store/discord';
import { useGmCampaign } from '../src/store/gmCampaign';
import { applyKind, firstSpec, startsOnAll, stepNumber, visibleFields } from '../src/battle/attackShape';
import { attackEntry } from '../src/battle/gm';
import { templateRenameNote } from '../src/documents/format';
import { LINK_POLL_CHECKS, LINK_POLL_MS, linkCodeText, webhookSavedText } from '../src/discord/format';
import type { ShapeForm } from '../src/api/attackForm';
import type { SavedGame } from '../src/store/games';

const request = link.request as jest.Mock;
const game: SavedGame = { name: 'Mesa', system: 'motus', gameId: 'abc123', hosts: ['100.1.1.1'], port: 5460, fingerprint: 'AB:CD', host: '100.1.1.1', lastUsed: '' };
const me = { id: 1, username: 'gm', display_name: 'GM', role: 'ADMIN', is_admin: true };
const ok = (body: unknown) => ({ status: 200, body: JSON.stringify(body) });

const form: ShapeForm = {
  fields: [
    { key: 'mira', label: 'AIM', kind: 'choice', tip: '', choices: [{ key: 'CELULA', label: 'pick a tile' }, { key: 'DIRECAO', label: 'mouse direction' }] },
    { key: 'alcance', label: 'RANGE', kind: 'number', tip: 't', min: 0, max: 60, step: 1 },
    { key: 'largura', label: 'WIDTH', kind: 'number', tip: 'w', min: 1, max: 9, step: 2 },
    { key: 'raio', label: 'SIZE', kind: 'number', tip: '', min: 0, max: 10, step: 1 },
  ],
  kinds: [
    { key: 'PROJETIL', label: 'PROJECTILE', hint: 'h1', fields: ['mira', 'alcance', 'largura'], preset: { mira: 'CELULA', alcance: 6, raio: 0 } },
    { key: 'CONE', label: 'CONE', hint: 'h2', fields: ['alcance', 'raio'], preset: { mira: 'DIRECAO', alcance: 0, raio: 3 } },
  ],
  spec: { origem: 'PIN', afeta: 'TODOS', largura: 1 },
};

describe('attack shape editor helpers', () => {
  it('a TYPE fills its preset over the base spec; ON starts at the first type', () => {
    expect(applyKind(form, 'CONE')).toEqual({ origem: 'PIN', afeta: 'TODOS', largura: 1, mira: 'DIRECAO', alcance: 0, raio: 3, tipo: 'CONE' });
    expect(firstSpec(form).tipo).toBe('PROJETIL');
  });
  it('the chosen type shows its own fields; ALL OPTIONS shows every one', () => {
    expect(visibleFields(form, applyKind(form, 'CONE'), false).map((f) => f.key)).toEqual(['alcance', 'raio']);
    expect(visibleFields(form, applyKind(form, 'CONE'), true).map((f) => f.key)).toEqual(['mira', 'alcance', 'largura', 'raio']);
  });
  it('steppers stay within min/max and width goes by 2', () => {
    const [, range, width] = form.fields as any[];
    expect(stepNumber(range, 0, -1)).toBe(0);
    expect(stepNumber(range, 60, 1)).toBe(60);
    expect(stepNumber(width, 1, 1)).toBe(3);
    expect(stepNumber(width, 9, 1)).toBe(9);
    expect(stepNumber(width, 1, -1)).toBe(1);
  });
  it('ALL OPTIONS opens on when a hidden field of the type differs from its preset', () => {
    expect(startsOnAll(form, applyKind(form, 'CONE'))).toBe(false);
    expect(startsOnAll(form, { ...applyKind(form, 'CONE'), mira: 'CELULA' })).toBe(true);
    expect(startsOnAll(form, null)).toBe(false);
  });
  it('ATTACK OFF sends ataque: null; untouched sends nothing', () => {
    const v = { name: 'a', acerto: '', dano: '', categoria: 'arma', on_hit: '' };
    expect(attackEntry(v, null)).toHaveProperty('ataque', null);
    expect(attackEntry(v, { tipo: 'CONE' }).ataque).toEqual({ tipo: 'CONE' });
    expect('ataque' in attackEntry(v)).toBe(false);
  });
});

let calls: { path: string; method: string; body: any }[];
let server: Record<string, (body: any, method: string) => any>;
beforeEach(() => {
  jest.useFakeTimers();
  request.mockReset();
  useDiscord.getState().reset();
  useGmCampaign.getState().reset();
  useSession.setState({ current: { game, token: 'tok', user: me } });
  calls = [];
  server = {
    'gm/discord': () => ok({ missions: true, developer: false, battle: false, captures: true }),
    'me/discord': () => ok({ linked: false }),
    'me/discord/code': () => ok({ code: 'ABC123', minutes: 10 }),
    'sheets': () => ok({ sheets: [], version: 1, attribute_limit: 5, discord_linked: true, requests_waiting: 0 }),
  };
  request.mockImplementation(async (url: string, _fp: string, method: string, _h: any, body: string | null) => {
    const path = url.split('/api/g/abc123/')[1];
    calls.push({ path, method, body: body ? JSON.parse(body) : null });
    const h = server[path.split('?')[0]];
    return h ? h(body ? JSON.parse(body) : null, method) : ok({});
  });
});
afterEach(() => { useDiscord.getState().reset(); jest.useRealTimers(); });
const tick = async (ms: number) => { jest.advanceTimersByTime(ms); for (let i = 0; i < 40; i++) await Promise.resolve(); };
const polls = () => calls.filter((c) => c.path === 'me/discord' && c.method === 'GET').length;

describe('DISCORD WEBHOOKS', () => {
  it('shows set / not set and never keeps a typed URL in the store after the save', async () => {
    await useDiscord.getState().loadWebhooks();
    expect(useDiscord.getState().webhooks).toEqual({ missions: true, developer: false, battle: false, captures: true });
    const url = 'https://discord.com/api/webhooks/1/SECRETTOKEN';
    server['gm/discord'] = (b, m) => (m === 'PUT' ? ok({ sent: ['mission'], status: { missions: true, developer: true, battle: false, captures: false } }) : ok({}));
    await useDiscord.getState().saveWebhooks({ developer: url, captures: false }, true);
    const put = calls.find((c) => c.method === 'PUT')!;
    expect(put.body).toEqual({ developer: url, captures: false, test: true });
    expect(JSON.stringify(useDiscord.getState())).not.toContain('SECRETTOKEN');
    expect(useDiscord.getState().webhooks!.developer).toBe(true);
    expect(useDiscord.getState().notice).toBe(webhookSavedText(true, ['mission']));
  });
  it('a refused save shows the PC text and still keeps no URL', async () => {
    server['gm/discord'] = (b, m) => (m === 'PUT' ? { status: 400, body: JSON.stringify({ error: 'invalid', message: 'Enter a Discord webhook URL beginning with https://discord.com/api/webhooks/.' }) } : ok({}));
    await expect(useDiscord.getState().saveWebhooks({ battle: 'SECRETTOKEN' }, false)).rejects.toBeTruthy();
    expect(useDiscord.getState().error).toContain('Enter a Discord webhook URL');
    expect(JSON.stringify(useDiscord.getState())).not.toContain('SECRETTOKEN');
  });
  it('a refused save, code or unlink reads the PC again before the error shows', async () => {
    const refuse = { status: 400, body: JSON.stringify({ error: 'invalid', message: 'No.' }) };
    server['gm/discord'] = (b, m) => (m === 'PUT' ? refuse : ok({ missions: false, developer: false, battle: true, captures: true }));
    await expect(useDiscord.getState().saveWebhooks({ battle: 'x' }, false)).rejects.toBeTruthy();
    expect(calls.filter((c) => c.path === 'gm/discord' && c.method === 'GET')).toHaveLength(1);
    expect(useDiscord.getState().webhooks).toEqual({ missions: false, developer: false, battle: true, captures: true });
    expect(useDiscord.getState().error).toBe('No.');
    server['me/discord/code'] = () => refuse;
    server['me/discord'] = (b, m) => (m === 'DELETE' ? refuse : ok({ linked: true }));
    await expect(useDiscord.getState().getCode()).rejects.toBeTruthy();
    expect(useDiscord.getState().linked).toBe(true);
    expect(calls.filter((c) => c.path === 'me/discord' && c.method === 'GET')).toHaveLength(1);
    await expect(useDiscord.getState().unlink()).rejects.toBeTruthy();
    expect(calls.filter((c) => c.path === 'me/discord' && c.method === 'GET')).toHaveLength(2);
    expect(useDiscord.getState().error).toBe('No.');
  });
  it('CLEAR sends an empty string for that channel only', async () => {
    server['gm/discord'] = (b, m) => (m === 'PUT' ? ok({ sent: [], status: { missions: false, developer: false, battle: false, captures: true } }) : ok({}));
    await useDiscord.getState().saveWebhooks({ missions: '' }, false);
    expect(calls.find((c) => c.method === 'PUT')!.body).toEqual({ missions: '' });
    expect(useDiscord.getState().notice).toBe('Webhook settings saved.');
  });
});

describe('LINK DISCORD', () => {
  it('GET CODE shows the code and polls every 5 s until linked, then stops', async () => {
    await useDiscord.getState().getCode();
    expect(useDiscord.getState().code).toEqual({ code: 'ABC123', minutes: 10 });
    expect(linkCodeText('ABC123')).toContain('!vincular ABC123');
    expect(linkCodeText('ABC123')).toContain('It works once, for 10 minutes.');
    await tick(LINK_POLL_MS);
    await tick(LINK_POLL_MS);
    expect(polls()).toBe(2);
    server['me/discord'] = () => ok({ linked: true });
    await tick(LINK_POLL_MS);
    expect(useDiscord.getState().linked).toBe(true);
    expect(useDiscord.getState().code).toBeNull();
    const n = polls();
    await tick(LINK_POLL_MS * 5);
    expect(polls()).toBe(n);
  });
  it('coming back to the tab with a code shown restarts the check, for what is left of the window', async () => {
    await useDiscord.getState().getCode();
    useDiscord.getState().stopPolling();            // the tab lost focus
    const n = polls();
    await tick(LINK_POLL_MS * 3);
    expect(polls()).toBe(n);
    await useDiscord.getState().loadLink();         // the tab is focused again
    await tick(LINK_POLL_MS * 2);
    expect(polls()).toBeGreaterThan(n + 1);
    server['me/discord'] = () => ok({ linked: true });
    await tick(LINK_POLL_MS);
    expect(useDiscord.getState().linked).toBe(true);
    const m = polls();
    await tick(LINK_POLL_MS * 3);
    expect(polls()).toBe(m);
  });
  it('does not restart after the code window is over', async () => {
    await useDiscord.getState().getCode();
    useDiscord.getState().stopPolling();
    await tick(LINK_POLL_MS * (LINK_POLL_CHECKS + 1));
    const n = polls();
    await useDiscord.getState().loadLink();
    await tick(LINK_POLL_MS * 4);
    expect(polls()).toBe(n + 1);                    // only the loadLink read itself
  });
  it('stops after 10 minutes without a link', async () => {
    await useDiscord.getState().getCode();
    await tick(LINK_POLL_MS * (LINK_POLL_CHECKS + 10));
    expect(polls()).toBe(LINK_POLL_CHECKS - 1);
  });
  it('stops on reset (sign-out) and when the screen stops it', async () => {
    await useDiscord.getState().getCode();
    await tick(LINK_POLL_MS);
    useDiscord.getState().reset();
    const n = polls();
    await tick(LINK_POLL_MS * 4);
    expect(polls()).toBe(n);
    await useDiscord.getState().getCode();
    useDiscord.getState().stopPolling();
    const m = polls();
    await tick(LINK_POLL_MS * 4);
    expect(polls()).toBe(m);
  });
  it('UNLINK deletes my link and shows the PC text', async () => {
    server['me/discord'] = (b, m) => (m === 'DELETE' ? { status: 204, body: '' } : ok({ linked: true }));
    await useDiscord.getState().loadLink();
    expect(useDiscord.getState().linked).toBe(true);
    await useDiscord.getState().unlink();
    expect(calls.some((c) => c.method === 'DELETE' && c.path === 'me/discord')).toBe(true);
    expect(useDiscord.getState().linked).toBe(false);
    expect(useDiscord.getState().notice).toBe('Discord unlinked. Use LINK DISCORD to link it again.');
  });
});

describe('ADD NPC and template rename', () => {
  it('ADD NPC sends name + balance to the NPC points route', async () => {
    server['gm/campaign/npc-points'] = () => ok({ npc_points: [] });
    server['gm/campaign'] = () => ok({ settings: [], npc_points: [], npc_points_max: 100 });
    await useGmCampaign.getState().setNpcPoints('Vex', 25);
    const put = calls.find((c) => c.path === 'gm/campaign/npc-points')!;
    expect(put.method).toBe('PUT');
    expect(put.body).toEqual({ name: 'Vex', balance: 25 });
  });
  it('the rename note shows only for a changed name of an existing template', () => {
    expect(templateRenameNote('CASE', 'CASE')).toBe('');
    expect(templateRenameNote('CASE', ' CASE ')).toBe('');
    expect(templateRenameNote('CASE', 'CASE 2')).toBe('Saving under a new name creates a copy.');
    expect(templateRenameNote(null, 'NEW')).toBe('');
    expect(templateRenameNote('CASE', '')).toBe('');
  });
});
