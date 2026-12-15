jest.mock('../src/native/link');
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => {}),
  deleteItemAsync: jest.fn(async () => {}),
}));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '0.12.0' } } }));
declare const require: any;
declare const __dirname: string;
const fs = require('fs');
const path = require('path');
import * as link from '../src/native/link';
import { BACKOFF_MS, CANCELLED_TEXT, CHECK_EVERY_MS, INSTALL_FAILED_TEXT, FAILED_TEXT, NOT_ALLOWED_TEXT, useUpdate } from '../src/update/check';
import { createdToSend, stamp } from '../src/documents/format';
import { suggestedPriceText } from '../src/gm/format';

const canInstall = link.canInstallPackages as jest.Mock;
const openSettings = link.openInstallSettings as jest.Mock;
const resumePending = link.resumePendingInstall as jest.Mock;
const addResult = link.addUpdateResultListener as jest.Mock;
const installApk = link.installApk as jest.Mock;

const release = (v: string) => async () => ({
  ok: true, status: 200,
  json: async () => ({ assets: [{ name: `LSH-Android-${v}.apk`, browser_download_url: `https://github.com/GabrielrMarcolan/LSH-Android/releases/download/v/LSH-Android-${v}.apk` }] }),
}) as unknown as Response;

beforeEach(() => {
  useUpdate.getState().reset();
  canInstall.mockReset().mockReturnValue(true);
  openSettings.mockReset();
  installApk.mockReset().mockResolvedValue('started');
  resumePending.mockReset().mockReturnValue(false);
  addResult.mockReset().mockReturnValue({ remove: () => {} });
});

describe('update check', () => {
  it('finds a newer release, compares numerically, and skips within 6 h unless forced', async () => {
    const f = jest.fn(release('0.12.1'));
    expect(await useUpdate.getState().checkForUpdate(false, f as any, 1000)).toBe('available');
    expect(useUpdate.getState().available).toEqual({ version: '0.12.1', apkUrl: 'https://github.com/GabrielrMarcolan/LSH-Android/releases/download/v/LSH-Android-0.12.1.apk' });
    expect(await useUpdate.getState().checkForUpdate(false, f as any, 1000 + CHECK_EVERY_MS - 1)).toBe('skipped');
    expect(f).toHaveBeenCalledTimes(1);
    expect(await useUpdate.getState().checkForUpdate(true, f as any, 2000)).toBe('available');
    expect(await useUpdate.getState().checkForUpdate(false, f as any, 2000 + CHECK_EVERY_MS)).toBe('available');
    expect(f).toHaveBeenCalledTimes(3);
  });
  it('the same or an older release offers nothing (0.9.0 < 0.12.0)', async () => {
    expect(await useUpdate.getState().checkForUpdate(true, release('0.9.0') as any)).toBe('latest');
    expect(useUpdate.getState().available).toBeNull();
  });
  it('no APK asset, or a fetch failure: nothing, no error, tries again next time', async () => {
    const none = async () => ({ ok: true, status: 200, json: async () => ({ assets: [] }) }) as unknown as Response;
    expect(await useUpdate.getState().checkForUpdate(false, none as any)).toBe('unknown');
    expect(await useUpdate.getState().checkForUpdate(true, (async () => { throw new Error('offline'); }) as any)).toBe('unknown');
    const s = useUpdate.getState();
    expect([s.available, s.error, s.checkedAt]).toEqual([null, null, null]);
  });
});

describe('UPDATE', () => {
  const withUpdate = () => useUpdate.setState({ available: { version: '0.13.0', apkUrl: 'https://github.com/GabrielrMarcolan/LSH-Android/releases/download/v/LSH-Android-0.13.0.apk' } });
  it('not allowed: opens the settings and says why; pressing again after allowing works', async () => {
    withUpdate();
    canInstall.mockReturnValue(false);
    await useUpdate.getState().startUpdate();
    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(installApk).not.toHaveBeenCalled();
    expect(useUpdate.getState().error).toBe(NOT_ALLOWED_TEXT);
    canInstall.mockReturnValue(true);
    await useUpdate.getState().startUpdate();
    expect(installApk).toHaveBeenCalledWith('https://github.com/GabrielrMarcolan/LSH-Android/releases/download/v/LSH-Android-0.13.0.apk');
    expect(useUpdate.getState().error).toBeNull();
    expect(useUpdate.getState().downloading).toBe(false);
  });
  it('a failed install sets the error, keeps the update and UPDATE can be pressed again', async () => {
    withUpdate();
    installApk.mockRejectedValueOnce(new Error('HTTP 500'));
    await useUpdate.getState().startUpdate();
    expect(useUpdate.getState().error).toBe(FAILED_TEXT);
    expect(useUpdate.getState().available).not.toBeNull();
    expect(useUpdate.getState().downloading).toBe(false);
    await useUpdate.getState().startUpdate();
    expect(installApk).toHaveBeenCalledTimes(2);
    expect(useUpdate.getState().error).toBeNull();
  });
  it('LATER hides the prompt without dropping the update', () => {
    withUpdate();
    useUpdate.getState().dismiss();
    expect(useUpdate.getState().dismissed).toBe(true);
    expect(useUpdate.getState().available).not.toBeNull();
  });
});

describe('update review fixes', () => {
  const withUpdate = () => useUpdate.setState({ available: { version: '0.13.0', apkUrl: 'https://github.com/GabrielrMarcolan/LSH-Android/releases/download/v/LSH-Android-0.13.0.apk' } });
  it('the installer result: ABORTED says cancelled, a refusal says not installed, UPDATE stays', async () => {
    withUpdate();
    await useUpdate.getState().startUpdate();
    const cb = addResult.mock.calls[0][0];
    cb('ABORTED', '');
    expect(useUpdate.getState().error).toBe(CANCELLED_TEXT);
    await useUpdate.getState().startUpdate();
    addResult.mock.calls[1][0]('CONFLICT', 'signature');
    expect(useUpdate.getState().error).toBe(INSTALL_FAILED_TEXT);
    expect(useUpdate.getState().available).not.toBeNull();
    await useUpdate.getState().startUpdate();
    addResult.mock.calls[2][0]('SUCCESS', '');
    expect(useUpdate.getState().error).toBeNull();
  });
  it('coming back to the foreground resumes a held-back install prompt, else checks', async () => {
    resumePending.mockReturnValueOnce(true);
    const spy = jest.spyOn(useUpdate.getState(), 'checkForUpdate');
    useUpdate.getState().onForeground();
    expect(resumePending).toHaveBeenCalledTimes(1);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
  it('a URL outside the LSH-Android releases is refused', async () => {
    useUpdate.setState({ available: { version: '0.13.0', apkUrl: 'https://evil.example/LSH-Android-0.13.0.apk' } });
    await useUpdate.getState().startUpdate();
    expect(installApk).not.toHaveBeenCalled();
    expect(useUpdate.getState().error).toBe(FAILED_TEXT);
  });
  it('after a failed check there is no new API call for 15 minutes (a forced one still runs)', async () => {
    const bad = jest.fn(async () => { throw new Error('offline'); });
    await useUpdate.getState().checkForUpdate(false, bad as any, 1000);
    expect(await useUpdate.getState().checkForUpdate(false, bad as any, 1000 + BACKOFF_MS - 1)).toBe('skipped');
    expect(bad).toHaveBeenCalledTimes(1);
    await useUpdate.getState().checkForUpdate(false, bad as any, 1000 + BACKOFF_MS);
    expect(bad).toHaveBeenCalledTimes(2);
    await useUpdate.getState().checkForUpdate(true, bad as any, 1000 + BACKOFF_MS + 1);
    expect(bad).toHaveBeenCalledTimes(3);
  });
  it('a forced check during one in flight awaits it and reports its result', async () => {
    let go!: () => void;
    const slow = jest.fn(() => new Promise<Response>((res) => { go = () => res(release('0.12.5')() as any); }));
    const first = useUpdate.getState().checkForUpdate(false, slow as any, 5000);
    const forced = useUpdate.getState().checkForUpdate(true, slow as any, 5000);
    expect(await useUpdate.getState().checkForUpdate(false, slow as any, 5000)).toBe('skipped');
    go();
    expect(await forced).toBe('available');
    expect(await first).toBe('available');
    expect(slow).toHaveBeenCalledTimes(1);
  });
  it('documents: an untouched Created at is not sent (the PC keeps its seconds); an edited one is', () => {
    expect(createdToSend('2026-12-11 09:30', '2026-12-11 09:30')).toBeNull();
    expect(createdToSend('', '2026-12-11 09:30')).toBeNull();
    expect(createdToSend('2026-12-12 10:00', '2026-12-11 09:30')).toBe('2026-12-12 10:00');
  });
});

describe('phone bug batch', () => {
  it('documents: Created at is the local date and time stamp', () => {
    const src = fs.readFileSync(path.join(__dirname, '../src/app/documents/[id].tsx'), 'utf8');
    expect(src).toContain('created_at: stamp(doc.created_at)');
    expect(stamp('2026-12-11T09:30:45')).toBe('2026-12-11 09:30');
  });
  it('audit: the empty text is the PC wording', () => {
    const src = fs.readFileSync(path.join(__dirname, '../src/app/audit.tsx'), 'utf8');
    expect(src).toContain('No audit records found.');
  });
  it('suggested price: the PC wording, (permanent) only with DATA', () => {
    expect(suggestedPriceText([40, 5])).toBe('40 RESOURCES + 5 DATA (permanent)');
    expect(suggestedPriceText([40, 0])).toBe('40 RESOURCES');
  });
  it('NPC attack screen: ATTACK is shown once (by the shape editor) and the unused label is gone', () => {
    const screen = fs.readFileSync(path.join(__dirname, '../src/app/gm/battle/attack.tsx'), 'utf8');
    expect(screen).not.toContain('form.ataque.label');
    const api = fs.readFileSync(path.join(__dirname, '../src/api/gmBattle.ts'), 'utf8');
    expect(api).not.toContain('single: string');
    const sid = fs.readFileSync(path.join(__dirname, '../src/app/gm/battle/[sid].tsx'), 'utf8');
    expect(sid).not.toContain('setPaintBusy');
  });
});
