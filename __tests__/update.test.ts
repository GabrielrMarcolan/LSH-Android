jest.mock('../src/native/link');
import { latestRelease, isNewer } from '../src/update/check';

function resp(ok: boolean, body: unknown, rawText?: string) {
  return async () => ({
    ok,
    status: ok ? 200 : 500,
    json: async () => {
      if (rawText !== undefined) return JSON.parse(rawText);
      return body;
    },
  }) as unknown as Response;
}

const release = {
  tag_name: 'v0.2.0',
  assets: [
    { name: 'notes.txt', browser_download_url: 'https://github.com/GabrielrMarcolan/LSH-Android/releases/download/v0.2.0/notes.txt' },
    { name: 'LSH-Android-0.2.0.apk', browser_download_url: 'https://github.com/GabrielrMarcolan/LSH-Android/releases/download/v0.2.0/LSH-Android-0.2.0.apk' },
  ],
};

describe('latestRelease', () => {
  it('picks the APK asset and its version', async () => {
    expect(await latestRelease(resp(true, release))).toEqual({ version: '0.2.0', apkUrl: 'https://github.com/GabrielrMarcolan/LSH-Android/releases/download/v0.2.0/LSH-Android-0.2.0.apk' });
  });
  it('is null on an HTTP error', async () => {
    expect(await latestRelease(resp(false, release))).toBeNull();
  });
  it('is null when the asset is not from the LSH-Android releases', async () => {
    expect(await latestRelease(resp(true, { assets: [{ name: 'LSH-Android-0.2.0.apk', browser_download_url: 'https://evil.example/LSH-Android-0.2.0.apk' }] }))).toBeNull();
  });
  it('is null without the asset', async () => {
    expect(await latestRelease(resp(true, { assets: [{ name: 'other.apk', browser_download_url: 'https://x/other.apk' }] }))).toBeNull();
  });
  it('is null on malformed JSON', async () => {
    expect(await latestRelease(resp(true, null, '{nope'))).toBeNull();
  });
  it('is null when the request times out', async () => {
    const hang = ((_u: string, init?: RequestInit) => new Promise((_, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    })) as unknown as typeof fetch;
    expect(await latestRelease(hang, 20)).toBeNull();
  });
  it('is null when fetch throws', async () => {
    expect(await latestRelease(async () => { throw new Error('offline'); })).toBeNull();
  });
});

describe('isNewer', () => {
  it('compares numerically', () => {
    expect(isNewer('0.1.1', '0.1.0')).toBe(true);
    expect(isNewer('0.1.0', '0.1.0')).toBe(false);
    expect(isNewer('0.1.0', '0.1.1')).toBe(false);
    expect(isNewer('0.10.0', '0.9.9')).toBe(true);
  });
});
