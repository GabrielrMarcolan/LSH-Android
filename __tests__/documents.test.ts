jest.mock('../src/native/link');
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
import * as link from '../src/native/link';
import { useSession } from '../src/store/session';
import { useDocuments } from '../src/store/documents';
import type { SavedGame } from '../src/store/games';

const request = link.request as jest.Mock;
const game: SavedGame = {
  name: 'Mesa', system: 'motus', gameId: 'abc123', hosts: ['100.1.1.1'], port: 5460,
  fingerprint: 'AB:CD', host: '100.1.1.1', lastUsed: '',
};
const me = { id: 1, username: 'ana', display_name: 'Ana', role: 'PLAYER', is_admin: false };
const ok = (body: unknown) => ({ status: 200, body: JSON.stringify(body) });
const fail = (status: number, error: string, message: string) => ({ status, body: JSON.stringify({ error, message }) });
const NOT_FOUND = 'Document not found or access denied.';
const row = (id: number, title = `Doc ${id}`) => ({ id, title, doc_type: 'GENERAL', division: 'GENERAL', clearance: 1, updated_at: '2026-12-11T09:00:00' });
const full = (id: number) => ({ ...row(id), body: 'text', created_at: '2026-12-10T08:00:00', updated_by: 7, updated_by_name: 'ana' });

let server: Record<string, (body: any, method: string) => any>;
let calls: { path: string; method: string; body: any }[];

beforeEach(() => {
  request.mockReset();
  useDocuments.getState().reset();
  useSession.setState({ current: { game, token: 'tok', user: me } });
  calls = [];
  server = {
    docs: () => ok({ documents: [row(1), row(2)], can_manage_templates: true, is_admin: false }),
    'docs/5': () => ok({ document: full(5) }),
  };
  request.mockImplementation(async (url: string, _fp: string, method: string, _h: any, body: string | null) => {
    const path = url.split('/api/g/abc123/')[1];
    const parsed = body ? JSON.parse(body) : null;
    calls.push({ path, method, body: parsed });
    const key = path.split('?')[0];
    return server[key] ? server[key](parsed, method) : ok({});
  });
});

describe('documents store', () => {
  it('lists with search and type filter and keeps the server caps', async () => {
    useDocuments.getState().watchList(true);
    await useDocuments.getState().setFilter('red & blue', 'MISSION');
    expect(calls[0].path).toBe('docs?q=red%20%26%20blue&type=MISSION');
    expect(useDocuments.getState().list!.map((d) => d.id)).toEqual([1, 2]);
    expect(useDocuments.getState().canManageTemplates).toBe(true);
    expect(useDocuments.getState().isAdmin).toBe(false);
  });

  it('a documents event re-reads the shown list and the open document', async () => {
    useDocuments.getState().watchList(true);
    await useDocuments.getState().open(5);
    await useDocuments.getState().refresh();
    calls.length = 0;
    server['docs/5'] = () => ok({ document: { ...full(5), title: 'Changed' } });
    await useDocuments.getState().onEvent(JSON.stringify({ type: 'documents', data: {} }));
    expect(calls.map((c) => c.path).sort()).toEqual(['docs', 'docs/5']);
    expect(useDocuments.getState().opened!.title).toBe('Changed');
  });

  it('a list that is not shown is not re-read on events', async () => {
    await useDocuments.getState().onEvent({ type: 'documents', data: {} });
    expect(calls).toEqual([]);
  });

  it.each([[403, 'forbidden'], [400, 'invalid']])(
    'a document that becomes unreachable while open (%i) closes it with the server text, no crash', async (status, code) => {
      await useDocuments.getState().open(5);
      expect(useDocuments.getState().opened!.id).toBe(5);
      server['docs/5'] = () => fail(status, code, NOT_FOUND);
      await useDocuments.getState().onEvent({ type: 'documents', data: {} });
      const s = useDocuments.getState();
      expect(s.revoked).toBe(5);
      expect(s.openId).toBeNull();
      expect(s.opened).toBeNull();
      expect(s.error).toBe(NOT_FOUND);
    });

  it('a network failure keeps the open document', async () => {
    await useDocuments.getState().open(5);
    server['docs/5'] = () => { throw Object.assign(new Error('x'), { code: 'UNREACHABLE' }); };
    await useDocuments.getState().refresh();
    expect(useDocuments.getState().opened!.id).toBe(5);
    expect(useDocuments.getState().revoked).toBeNull();
  });

  it('edit sends expected_updated_at and returns the server notice; a 403 on save closes the document', async () => {
    await useDocuments.getState().open(5);
    server['docs/5'] = (b, m) => (m === 'PUT' ? ok({ overwritten: 'gm', notice: 'Saved. gm also saved this document.' }) : ok({ document: full(5) }));
    const r = await useDocuments.getState().save(5, {
      title: 'T', body: 'B', clearance: 2, created_at: null, expected_updated_at: '2026-12-11T09:00:00',
    });
    expect(r.notice).toContain('gm also saved');
    const put = calls.find((c) => c.method === 'PUT')!;
    expect(put.path).toBe('docs/5');
    expect(put.body.expected_updated_at).toBe('2026-12-11T09:00:00');
    server['docs/5'] = (b, m) => fail(403, 'forbidden', NOT_FOUND);
    await expect(useDocuments.getState().save(5, { title: 'T', body: 'B', clearance: 2, created_at: null, expected_updated_at: null })).rejects.toBeTruthy();
    expect(useDocuments.getState().revoked).toBe(5);
    expect(useDocuments.getState().error).toBe(NOT_FOUND);
  });

  it('a 400 on save keeps the document open and shows the text', async () => {
    await useDocuments.getState().open(5);
    server['docs/5'] = (b, m) => (m === 'PUT' ? fail(400, 'invalid', 'Clearance too high.') : ok({ document: full(5) }));
    await expect(useDocuments.getState().save(5, { title: 'T', body: 'B', clearance: 9, created_at: null, expected_updated_at: null })).rejects.toBeTruthy();
    expect(useDocuments.getState().opened!.id).toBe(5);
    expect(useDocuments.getState().error).toBe('Clearance too high.');
  });

  it('delete closes the document; create returns the id; restore false is reported as false', async () => {
    await useDocuments.getState().open(5);
    server['docs/5'] = (b, m) => (m === 'DELETE' ? { status: 204, body: '' } : ok({ document: full(5) }));
    await useDocuments.getState().remove(5);
    expect(useDocuments.getState().openId).toBeNull();
    server.docs = (b, m) => (m === 'POST' ? ok({ id: 9 }) : ok({ documents: [], can_manage_templates: false, is_admin: false }));
    expect(await useDocuments.getState().create({ title: 'N', doc_type: 'GENERAL', division: 'GENERAL', clearance: 1, body: 'b', extra: {} })).toBe(9);
    server['docs/trash/3/restore'] = () => ok({ restored: false });
    expect(await useDocuments.getState().restore(3)).toBe(false);
  });

  it('PUT carries its JSON body and DELETE carries none', async () => {
    await useDocuments.getState().open(5);
    await useDocuments.getState().save(5, { title: 'T', body: 'B', clearance: 1, created_at: null, expected_updated_at: null });
    await useDocuments.getState().remove(5);
    const put = request.mock.calls.find((c) => c[2] === 'PUT')!;
    expect(JSON.parse(put[4]).title).toBe('T');
    expect(put[3]['Content-Type']).toBe('application/json');
    const del = request.mock.calls.find((c) => c[2] === 'DELETE')!;
    expect(del[4]).toBeNull();
  });
});

describe('document templates', () => {
  const tform = { doc_type: 'GENERAL', divisions: ['GENERAL'], default_division: 'GENERAL', clearance_max: 3, default_clearance: 3, timestamp: 'now', fields: [] };

  it('reads the list and the form, encoding a name with a space', async () => {
    server.templates = () => ok({ templates: [{ name: 'CASE FILE', doc_type: 'GENERAL', fields: [], body_pattern: 'x' }] });
    server['templates/CASE%20FILE/form'] = () => ok(tform);
    await useDocuments.getState().loadTemplates();
    expect(useDocuments.getState().templates!.map((t) => t.name)).toEqual(['CASE FILE']);
    const api = require('../src/api/documents');
    expect((await api.templateForm('CASE FILE')).default_clearance).toBe(3);
    expect(calls.map((c) => c.path)).toEqual(['templates', 'templates/CASE%20FILE/form']);
  });

  it('creates from a template with the body as sent', async () => {
    server['templates/CASE%20FILE/documents'] = () => ok({ id: 9 });
    const body = { title: 'T', division: 'GENERAL', clearance: 2, timestamp: 'now', values: { n: '3' } };
    expect(await useDocuments.getState().createFromTemplate('CASE FILE', body)).toBe(9);
    expect(calls[0]).toMatchObject({ path: 'templates/CASE%20FILE/documents', method: 'POST', body });
  });

  it('keeps the server refusal of a create as the error and rethrows', async () => {
    server['templates/CASE%20FILE/documents'] = () => fail(400, 'invalid', 'Number must be a whole number.');
    await expect(useDocuments.getState().createFromTemplate('CASE FILE', { title: 'T', division: 'GENERAL', clearance: 1, timestamp: '', values: {} }))
      .rejects.toMatchObject({ message: 'Number must be a whole number.' });
    expect(useDocuments.getState().error).toBe('Number must be a whole number.');
  });

  it('saves and deletes by PUT / DELETE, refusals shown as is', async () => {
    server['templates/CASE%20FILE'] = (_b, m) => (m === 'PUT' ? ok({ id: 1 }) : ok({ deleted: true }));
    const values = { doc_type: 'CUSTOM', fields: [{ key: 'a', label: 'A', type: 'text', required: false, default: '', options: [], indent: 0 }], body_pattern: '{a}' };
    await useDocuments.getState().saveTemplate('CASE FILE', values);
    expect(calls[0]).toMatchObject({ path: 'templates/CASE%20FILE', method: 'PUT', body: values });
    expect(await useDocuments.getState().removeTemplate('CASE FILE')).toBe(true);
    expect(calls.find((c) => c.method === 'DELETE')!.path).toBe('templates/CASE%20FILE');
    server['templates/CASE%20FILE'] = () => fail(403, 'forbidden', 'Only L4+ may manage templates.');
    await expect(useDocuments.getState().removeTemplate('CASE FILE')).rejects.toMatchObject({ message: 'Only L4+ may manage templates.' });
    expect(useDocuments.getState().error).toBe('Only L4+ may manage templates.');
  });
});
