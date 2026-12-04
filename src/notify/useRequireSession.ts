import { useEffect, useRef } from 'react';
import { useRouter } from 'expo-router';
import { useSession } from '../store/session';
import { rememberRoute, toGamesList } from './pending';

/**
 * For screens a notification can open directly (/chat/<id>, /notifications). Opened without the
 * session of `game` (the link's ?game=; none: any session will do) — a cold start, or another game
 * signed in — it remembers `route` with that game and goes to the games list, which restores that
 * game and then opens `route` (a chat id never shows under the wrong game). A session that ends
 * while the screen is open is left to the tabs layout (back to the games list, nothing remembered).
 * true while the right session exists.
 */
export function useRequireSession(route: string, game?: string | null): boolean {
  const router = useRouter();
  const currentGame = useSession((s) => s.current?.game.gameId ?? null);
  const wanted = game || null;
  const ok = currentGame !== null && (wanted === null || wanted === currentGame);
  const handled = useRef(ok);

  useEffect(() => {
    if (ok) {
      handled.current = true;
      return;
    }
    if (handled.current) return;
    handled.current = true; // (once)
    rememberRoute(route, wanted);
    toGamesList(router);
  }, [ok, route, wanted, router]);

  return ok;
}
