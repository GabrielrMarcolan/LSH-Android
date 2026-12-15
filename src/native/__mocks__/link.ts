// Jest mock for src/native/link.ts: `jest.mock('../native/link')` picks this file up.
// Every export is a jest.fn(); emit(e) delivers an event to the registered listeners.
import type { HttpResult, LinkEvent } from '../link';

export type { HttpResult, LinkErrorCode, LinkEvent } from '../link';

const listeners = new Set<(e: LinkEvent) => void>();

export const request = jest.fn(async (): Promise<HttpResult> => ({ status: 200, body: '{}' }));
export const connect = jest.fn();
export const disconnect = jest.fn();
export const setForeground = jest.fn();
export const setBackgroundEnabled = jest.fn();
export const cancelNotification = jest.fn();
export const readCrash = jest.fn((): string | null => null);
export const clearCrash = jest.fn();
export const copyText = jest.fn();
export const isIgnoringBatteryOptimizations = jest.fn(() => true);
export const requestIgnoreBatteryOptimizations = jest.fn(async () => {});
export const canInstallPackages = jest.fn(() => true);
export const openInstallSettings = jest.fn();
export const installApk = jest.fn(async (_url: string) => 'started');
export const addUpdateProgressListener = jest.fn((_fn: (p: number) => void) => ({ remove: () => {} }));
export const resumePendingInstall = jest.fn(() => false);
export const addUpdateResultListener = jest.fn((_fn: (s: string, m: string) => void) => ({ remove: () => {} }));
export const addLinkListener = jest.fn((fn: (e: LinkEvent) => void) => {
  listeners.add(fn);
  return { remove: () => { listeners.delete(fn); } };
});

export function emit(e: LinkEvent): void {
  for (const fn of [...listeners]) fn(e);
}
