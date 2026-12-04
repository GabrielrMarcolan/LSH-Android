// Writes the stack trace of any uncaught native (Java/Kotlin) exception to
// <filesDir>/lsh-crash.txt before the app dies, so src/crash/CrashGate.tsx can show it on the
// next launch. Release builds are minified: retrace with the build's mapping.txt.
const { withMainApplication } = require('expo/config-plugins');

const MARK = 'lsh-crash.txt';
const HANDLER = `
    val lshPreviousHandler = Thread.getDefaultUncaughtExceptionHandler()
    Thread.setDefaultUncaughtExceptionHandler { thread, error ->
      try {
        java.io.File(filesDir, "${MARK}").writeText(android.util.Log.getStackTraceString(error))
      } catch (_: Throwable) {}
      lshPreviousHandler?.uncaughtException(thread, error)
    }`;

module.exports = function withCrashFile(config) {
  return withMainApplication(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (!src.includes(MARK)) {
      const next = src.replace(/(override fun onCreate\(\) \{\n\s*super\.onCreate\(\))/, `$1${HANDLER}`);
      if (next === src) throw new Error('withCrashFile: could not find onCreate in MainApplication');
      src = next;
    }
    cfg.modResults.contents = src;
    return cfg;
  });
};
