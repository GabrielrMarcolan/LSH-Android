// The route a tapped notification wanted while its game's session was not open (a cold start, or
// another game signed in): the games list restores that game, then the route opens once, and only
// under that game (a chat id never opens under the wrong game).
import type { SavedGame } from '../store/games';
import { openRoute } from './route';

let pending: { route: string; game: string | null } | null = null;

/** `game`: the game the link names (null: whichever game gets restored). */
export function rememberRoute(route: string, game: string | null = null): void {
  pending = { route, game };
}

export function hasPendingRoute(): boolean {
  return pending !== null;
}

/** The game the remembered route belongs to (null: none named). */
export function pendingGame(): string | null {
  return pending?.game ?? null;
}

export function clearPendingRoute(): void {
  pending = null;
}

/** The remembered route if it may open under `gameId`, cleared either way: it is used once. */
export function takePendingFor(gameId: string): string | null {
  const wish = pending;
  pending = null;
  if (!wish || (wish.game !== null && wish.game !== gameId)) return null;
  return wish.route;
}

/** The saved game `wanted` names, else the game used last; null without games. */
export function gameToResume(games: SavedGame[], wanted: string | null = null): SavedGame | null {
  const named = wanted ? games.find((g) => g.gameId === wanted) : undefined;
  if (named) return named;
  let best: SavedGame | null = null;
  let bestAt = -Infinity;
  for (const g of games) {
    const t = Date.parse(g.lastUsed);
    const at = isNaN(t) ? -Infinity : t;
    if (best === null || at > bestAt) {
      best = g;
      bestAt = at;
    }
  }
  return best;
}

type Nav = { push(href: string): void; replace(href: string): void; navigate(href: string): void };

/**
 * After a game's session opened (restore or SIGN IN): the CHAT tab, then the remembered route if
 * it belongs to this game (the tabs mount first; /chat is the tab itself).
 */
export function openAfterSignIn(router: Nav, gameId: string): void {
  const route = takePendingFor(gameId);
  router.replace('/(tabs)/chat');
  if (route && route !== '/chat') setTimeout(() => openRoute(router, route), 0);
}

/** Back to the games list with nothing stacked under it (a chat of another game must not stay). */
export function toGamesList(router: Nav & { canDismiss(): boolean; dismissAll(): void }): void {
  if (router.canDismiss()) router.dismissAll();
  router.replace('/');
}
