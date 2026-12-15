// The PC's Discord texts (qt_app: configure_webhooks, link_discord), word for word.
export const WEBHOOK_CHANNELS = [
  { key: 'missions', label: 'Mission / player webhook' },
  { key: 'developer', label: 'Developer updates webhook' },
  { key: 'battle', label: 'Battle / dice webhook' },
] as const;
export const WEBHOOK_NOTE = 'Webhook URLs are stored on this PC, for this database only (each game posts to its own Discord channels). Test messages are sent asynchronously.';
export const CAPTURES_LABEL = 'Post LSH captures / losses to the mission webhook';

export function webhookSavedText(test: boolean, sent: string[]): string {
  let message = 'Webhook settings saved.';
  if (test) message += sent.length ? ` Test message dispatch requested for: ${sent.join(', ')}.` : ' No test message was dispatched.';
  return message;
}
export const linkCodeText = (code: string): string =>
  `Your code: ${code}   —   on Discord type  !vincular ${code}  (in any channel or in a DM to the bot). It works once, for 10 minutes.`;
export const LINKED_TEXT = 'Linked on Discord: your fichas, turn pings and !iniciativa now use this account.';
export const UNLINKED_TEXT = 'Discord unlinked. Use LINK DISCORD to link it again.';

/** every 5 s for 10 minutes */
export const LINK_POLL_MS = 5000;
export const LINK_POLL_CHECKS = 120;
