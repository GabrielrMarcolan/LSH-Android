// Pure helpers for notifications (no rendering), so jest can test them.

/** The `notify` of an event frame: tag `chat:<cid>` / `chat` / `note:<id>`; the stage-1 notice has none. */
export type Notify = { title?: string; body?: string; tag?: string; open?: string };

/** An lsh:// link split into its path ("chat/12") and query ("game=abc"); null when not ours. */
function parts(open: string): { path: string; query: string } | null {
  if (typeof open !== 'string') return null;
  const m = /^lsh:\/\/([^?#]*)(?:\?([^#]*))?$/.exec(open);
  return m ? { path: m[1], query: m[2] ?? '' } : null;
}

function hasParam(query: string, name: string, value: string): boolean {
  return query.split('&').some((pair) => pair === `${name}=${value}`);
}

/** The app route of a notification's `open` link (its query ignored, except `tab=requests` of a GM battle); null when it is not one of ours. */
export function routeFor(open: string): string | null {
  const p = parts(open);
  if (!p) return null;
  if (p.path === 'chat') return '/chat';
  if (p.path === 'ficha') return '/ficha';
  if (p.path === 'batalha') return '/batalha';
  if (p.path === 'notifications') return '/notifications';
  const g = /^gm\/battle\/(\d+)$/.exec(p.path);   // a battle request for the GM: opens that session
  if (g) return `/gm/battle/${g[1]}${hasParam(p.query, 'tab', 'requests') ? '?tab=requests' : ''}`;
  const m = /^chat\/(\d+)$/.exec(p.path);
  return m ? `/chat/${m[1]}` : null;
}

/** The game a link belongs to (`?game=<id>`, added by the phone for Android notifications); null without one. */
export function gameFor(open: string): string | null {
  const p = parts(open);
  if (!p) return null;
  for (const pair of p.query.split('&')) {
    const eq = pair.indexOf('=');
    if (eq < 0 || pair.slice(0, eq) !== 'game') continue;
    try {
      const game = decodeURIComponent(pair.slice(eq + 1).replace(/\+/g, ' '));
      return game || null;
    } catch {
      return null; // (malformed escape)
    }
  }
  return null;
}

/** The tab routes a notification link resumes (cold start / another game): CHAT, FICHA and BATALHA. */
export function resumableTab(pathname: string): '/chat' | '/ficha' | '/batalha' | null {
  return pathname === '/chat' || pathname === '/ficha' || pathname === '/batalha' ? pathname : null;
}

export type NavMode = 'push' | 'replace' | 'navigate' | 'none';

/**
 * How to go to a routeFor() route from `currentPath` while conversation `openId` is open: the CHAT
 * tab is selected; a conversation replaces the conversation on screen (no chat stacked on a chat),
 * but is pushed over any other screen (BACK returns there); the screen already shown is not stacked
 * again.
 */
export function navMode(route: string, openId: number | null, currentPath: string): NavMode {
  if (route === currentPath) return 'none';
  // (the same screen with a query: its params change, nothing is stacked)
  if (route.includes('?') && route.split('?')[0] === currentPath) return 'replace';
  if (route === '/chat' || route === '/ficha' || route === '/batalha') return 'navigate';
  const chat = /^\/chat\/\d+$/;
  if (openId !== null && chat.test(route) && chat.test(currentPath)) return 'replace';
  return 'push';
}

/** In-app banner: not for the conversation already on screen. */
export function shouldBanner(notify: Notify, openId: number | null): boolean {
  return !(openId !== null && notify.tag === `chat:${openId}`);
}

type Nav = { push(href: string): void; replace(href: string): void; navigate(href: string): void };

/** Goes to a routeFor() route as navMode() says. */
export function openRoute(router: Nav, route: string, openId: number | null = null, currentPath = ''): void {
  const mode = navMode(route, openId, currentPath);
  if (mode !== 'none') router[mode](route);
}

/** Notification categories about a chat message (their rows open the CHAT tab). */
export function opensChat(category: string): boolean {
  return category === 'MESSAGE' || category === 'SQUAD';
}

/** A notification row the player has not read yet. */
export function isUnread(row: { read_at?: string | null }): boolean {
  return !row.read_at;
}
