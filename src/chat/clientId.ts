// One random id per chat message, kept while that message is unsent so a RETRY reaches the server
// with the same id (it stores the message once), and made fresh after success or an edit.
export type DraftId = { id: string; sig: string } | null;

const MAX_ID = 64;

export function newClientId(): string {
  const random = () => Math.random().toString(36).slice(2, 12);
  return `${Date.now().toString(36)}-${random()}${random()}`.slice(0, MAX_ID);
}

/** The id for the message being sent: the one already made for this same content (a retry), else a new one. */
export function draftId(current: DraftId, sig: string): { id: string; sig: string } {
  return current && current.sig === sig ? current : { id: newClientId(), sig };
}

/** What identifies the message's content: its text and files. */
export function draftSignature(text: string, files: { file_name: string; data_b64: string }[]): string {
  return JSON.stringify([text, files.map((f) => [f.file_name, f.data_b64.length])]);
}
