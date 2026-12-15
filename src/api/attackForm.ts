// The attack shape editor's form (fields, delivery types, base spec) as the PC's targeting module defines it.
import { authed, LshError } from './client';
import { messages as texts } from './messages';
import { useSession } from '../store/session';

export type AttackShape = Record<string, any>;
export type ShapeField =
  | { key: string; label: string; kind: 'choice'; tip: string; choices: { key: string; label: string }[] }
  | { key: string; label: string; kind: 'number'; tip: string; min: number; max: number; step: number };
export type ShapeKind = { key: string; label: string; hint: string; fields: string[]; preset: AttackShape };
export type ShapeForm = { fields: ShapeField[]; kinds: ShapeKind[]; spec: AttackShape };

// (one request shared by every die row on the screen; per session token, dropped when it fails)
let cached: { token: string; promise: Promise<ShapeForm> } | null = null;
export function attackForm(): Promise<ShapeForm> {
  const cur = useSession.getState().current;
  if (!cur) return Promise.reject(new LshError('unauthorized', texts.unauthorized));
  if (cached && cached.token === cur.token) return cached.promise;
  const promise: Promise<ShapeForm> = authed(cur.game, cur.token, 'GET', 'attack-form');
  cached = { token: cur.token, promise };
  promise.catch(() => { if (cached?.promise === promise) cached = null; });
  return promise;
}
