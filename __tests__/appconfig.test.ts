// The session token lives in app-private storage: Android backups must not carry it to another phone.
const appJson = require('../app.json');
const dynamic = require('../app.config.js');

describe('app config', () => {
  it('turns Android backups off, also for the dev variant', () => {
    expect(appJson.expo.android.allowBackup).toBe(false);
    const before = process.env.APP_VARIANT;
    try {
      jest.isolateModules(() => {
        process.env.APP_VARIANT = 'development';
        const dev = require('../app.config.js')({ config: appJson.expo });
        expect(dev.android.package).toBe('com.lsh.databank.dev');
        expect(dev.android.allowBackup).toBe(false);
      });
    } finally {
      if (before === undefined) delete process.env.APP_VARIANT; else process.env.APP_VARIANT = before;
    }
    expect(dynamic({ config: appJson.expo }).android.allowBackup).toBe(false);
  });
});
