// Small module-level picture cache: user id -> {version, image_b64}. Fetches only what is missing.
import { useEffect, useState } from 'react';
import * as api from '../api/chat';

const cache = new Map<number, api.Avatar>();
const asked = new Set<number>();
const listeners = new Set<() => void>();

export function avatarOf(id: number | null | undefined): api.Avatar | undefined {
  return id == null ? undefined : cache.get(id);
}

export function clearAvatars(): void {
  cache.clear();
  asked.clear();
}

/** Loads the pictures of `ids` once per session; re-renders the caller when they arrive. */
export function useAvatars(ids: (number | null | undefined)[]): void {
  const [, tick] = useState(0);
  const key = [...new Set(ids.filter((i): i is number => typeof i === 'number'))].sort((a, b) => a - b).join(',');
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  useEffect(() => {
    const want = key ? key.split(',').map(Number).filter((i) => !asked.has(i)) : [];
    if (want.length === 0) return;
    want.forEach((i) => asked.add(i));
    const known: Record<number, number> = {};
    want.forEach((i) => { known[i] = cache.get(i)?.version ?? 0; });
    api.avatars(want, known).then((pics) => {
      for (const [id, pic] of Object.entries(pics ?? {})) cache.set(Number(id), pic);
      listeners.forEach((l) => l());
    }).catch(() => { want.forEach((i) => asked.delete(i)); });
  }, [key]);
}
