// All phone networking goes through the lsh-link native module (modules/lsh-link):
// HTTPS and the WebSocket pin the service's self-signed certificate by its SHA-256
// fingerprint (from the phone invite), and the WebSocket can live on in a foreground
// service so notifications arrive with the app closed. Tests use __mocks__/link.ts.
import LshLink from '../../modules/lsh-link';

export type LinkErrorCode = 'UNREACHABLE' | 'TIMEOUT' | 'PIN_MISMATCH';
export type HttpResult = { status: number; body: string };

/** One HTTPS call. Rejects with an error whose `code` is a LinkErrorCode. */
export function request(url: string, fingerprint: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  headers: Record<string, string>, body: string | null, timeoutMs: number): Promise<HttpResult> {
  return LshLink.request(url, fingerprint, method, headers, body, timeoutMs);
}

/**
 * Opens (or keeps) the WebSocket for `key`. Sends {"type":"resume","after":N} on every open,
 * N being the last event id seen (starting at `after`; a {"type":"resync","id":N} frame sets it
 * too); reconnects with back-off 1, 2, 4 … 30 s; stops as described on LinkEvent. Calling it again with the same url, fingerprint and
 * token keeps the live (or retrying) socket and its cursor, re-emitting `open` if it is open;
 * `after` only seeds a new connection (0: the service answers with a resync to its newest id).
 */
export function connect(key: string, wsUrl: string, fingerprint: string, token: string, after: number): void {
  LshLink.connect(key, wsUrl, fingerprint, token, after);
}

export function disconnect(key: string): void {
  LshLink.disconnect(key);
}

/** Call on AppState changes: in the background, events with `notify` become Android notifications. */
export function setForeground(foreground: boolean): void {
  LshLink.setForeground(foreground);
}

/** true: keep the last connect()ed socket alive in a foreground service (also after a reboot). */
export function setBackgroundEnabled(enabled: boolean, gameName: string): void {
  LshLink.setBackgroundEnabled(enabled, gameName);
}

/** Removes the Android notification of `tag` (e.g. "chat:12" when that conversation opens). */
export function cancelNotification(tag: string): void {
  LshLink.cancelNotification(tag);
}

/** The native crash text of the last run (plugins/withCrashFile.js), or null. */
export function readCrash(): string | null {
  return LshLink.readCrash();
}

export function clearCrash(): void {
  LshLink.clearCrash();
}

/** Puts `text` on the Android clipboard. */
export function copyText(text: string): void {
  LshLink.copyText(text);
}

/** true when Android lets LSH install apps ("install unknown apps"). */
export function canInstallPackages(): boolean {
  return LshLink.canInstallPackages();
}

/** Opens the "install unknown apps" setting for LSH. */
export function openInstallSettings(): void {
  LshLink.openInstallSettings();
}

/** Downloads a release APK (GitHub hosts only) and opens Android's install prompt; resolves 'started'. */
export function installApk(url: string): Promise<string> {
  return LshLink.installApk(url);
}

/** Shows the install confirmation Android asked for while LSH was in the background; true when there was one. */
export function resumePendingInstall(): boolean {
  return LshLink.resumePendingInstall();
}

/** The installer's end result after installApk 'started': status 'SUCCESS' | 'ABORTED' | 'CONFLICT' | 'INCOMPATIBLE' | ... */
export function addUpdateResultListener(fn: (status: string, message: string) => void): { remove(): void } {
  return LshLink.addListener('updateResult', (e) => fn(e.status, e.message));
}

/** Download progress of installApk, 0-100. */
export function addUpdateProgressListener(fn: (percent: number) => void): { remove(): void } {
  return LshLink.addListener('updateProgress', (e) => fn(e.percent));
}

export function isIgnoringBatteryOptimizations(): boolean {
  return LshLink.isIgnoringBatteryOptimizations();
}

export function requestIgnoreBatteryOptimizations(): Promise<void> {
  return LshLink.requestIgnoreBatteryOptimizations();
}

/**
 * kind 'open': socket open (resume sent), data ''.
 * kind 'event': one server message, data = its raw JSON text (an event or {"type":"resync"}).
 * kind 'closed': the server closed the socket, `code` = close code, data = reason. 4401 (also
 *   an upgrade refused with HTTP 401, data 'HTTP_401') and 4403 (data 'unknown_game' |
 *   'refused' | 'system_unsupported') are final and turn background mode off; anything else
 *   (e.g. 1013, data 'game_offline') reconnects with back-off. disconnect() of the background
 *   game also stops the background service.
 * kind 'error': the connection failed, data = 'UNREACHABLE' | 'TIMEOUT' | 'PIN_MISMATCH' or
 *   'HTTP_<status>' for a refused upgrade. 'PIN_MISMATCH' and 'HTTP_404' are final
 *   (background mode stays enabled; an app update or a new invite fixes them, then connect()
 *   again); 'HTTP_426' (API level differs) retries every 10 minutes, so a GM who updates the
 *   PC later gets the phone back by itself; the rest, 'HTTP_403' included, reconnect with back-off (HTTP_403 waits 30, 60, 120, then 300 s).
 */
export type LinkEvent = { key: string; kind: 'open' | 'event' | 'closed' | 'error'; data: string; code?: number };

export function addLinkListener(fn: (e: LinkEvent) => void): { remove(): void } {
  return LshLink.addListener('onLink', (e) => fn(e as LinkEvent));
}
