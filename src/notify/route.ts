// Pure helpers for notifications (no rendering), so jest can test them.

/** The `notify` of an event frame: tag `chat:<cid>` / `chat` / `note:<id>`; the stage-1 notice has none. */
export type Notify = { title?: string; body?: string; tag?: string; open?: string };

/** The app route of a notification's `open` link; null when it is not one of ours. */
export function routeFor(open: string): string | null {
  if (typeof open !== 'string') return null;
  if (open === 'lsh://chat') return '/chat';
  if (open === 'lsh://notifications') return '/notifications';
  const m = /^lsh:\/\/chat\/(\d+)$/.exec(open);
  return m ? `/chat/${m[1]}` : null;
}

/** In-app banner: not for the conversation already on screen. */
export function shouldBanner(notify: Notify, openId: number | null): boolean {
  return !(openId !== null && notify.tag === `chat:${openId}`);
}

/** Goes to a routeFor() route: the CHAT tab is selected, the other screens are pushed. */
export function openRoute(router: { push(href: string): void; navigate(href: string): void }, route: string): void {
  if (route === '/chat') router.navigate(route);
  else router.push(route);
}

/** Notification categories about a chat message (their rows open the CHAT tab). */
export function opensChat(category: string): boolean {
  return category === 'MESSAGE' || category === 'SQUAD';
}

/** A notification row the player has not read yet. */
export function isUnread(row: { read_at?: string | null }): boolean {
  return !row.read_at;
}
