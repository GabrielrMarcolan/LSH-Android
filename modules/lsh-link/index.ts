// The raw native module. App code uses src/native/link.ts, which types and wraps it.
import { NativeModule, requireNativeModule } from 'expo';

export type NativeLinkEvent = { key: string; kind: string; data: string; code?: number };

export type UpdateProgressEvent = { percent: number };

export type UpdateResultEvent = { status: string; message: string };

type LshLinkEvents = { onLink(event: NativeLinkEvent): void; updateProgress(event: UpdateProgressEvent): void; updateResult(event: UpdateResultEvent): void };

declare class LshLinkModule extends NativeModule<LshLinkEvents> {
  request(url: string, fingerprint: string, method: string, headers: Record<string, string>,
    body: string | null, timeoutMs: number): Promise<{ status: number; body: string }>;
  connect(key: string, wsUrl: string, fingerprint: string, token: string, after: number): void;
  disconnect(key: string): void;
  setForeground(foreground: boolean): void;
  setBackgroundEnabled(enabled: boolean, gameName: string): void;
  cancelNotification(tag: string): void;
  readCrash(): string | null;
  clearCrash(): void;
  copyText(text: string): void;
  canInstallPackages(): boolean;
  openInstallSettings(): void;
  installApk(url: string): Promise<string>;
  resumePendingInstall(): boolean;
  isIgnoringBatteryOptimizations(): boolean;
  requestIgnoreBatteryOptimizations(): Promise<void>;
}

export default requireNativeModule<LshLinkModule>('LshLink');
