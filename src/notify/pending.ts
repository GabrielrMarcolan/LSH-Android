// The route a tapped notification wanted while there was no session yet (cold start): the
// games list restores a game, and the tabs open this route once the session exists.
import type { SavedGame } from '../store/games';

let pending: string | null = null;

export function rememberRoute(route: string): void {
  pending = route;
}

export function hasPendingRoute(): boolean {
  return pending !== null;
}

/** The remembered route, cleared: it is opened once. */
export function takePendingRoute(): string | null {
  const route = pending;
  pending = null;
  return route;
}

/** The game used last (the one the notification most likely came from); null without games. */
export function gameToResume(games: SavedGame[]): SavedGame | null {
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
