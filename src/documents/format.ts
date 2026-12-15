// Wording of the DOCUMENTS screens (the PC's texts). Pure: no rule is computed here.
import type { DocumentRow } from '../api/documents';

export const deleteQuestion = (title: string): string => `Move '${title}' to trash?`;
export const NOT_IN_TRASH = 'That document is no longer in the trash.';
export const RESTORED = 'Document restored.';

/** "MISSION · CONQUISTA · L2"; templated documents lead with "CASE #3". */
export function rowLine(d: DocumentRow): string {
  const tpl = d.template_name ? `${d.template_name} #${d.template_number ?? ''} · ` : '';
  return `${tpl}${d.doc_type} · ${d.division} · L${d.clearance}`;
}

/** The ISO-ish stamp the server keeps, shortened for lists ("2026-12-11 09:30"). */
export const stamp = (s: string | null | undefined): string => (s ?? '').replace('T', ' ').slice(0, 16);

/** The created_at to send on SAVE: null (the PC keeps the stored time, seconds included) while the field still shows the stamp of the original. */
export const createdToSend = (field: string, original: string): string | null =>
  field.trim() === '' || field.trim() === original ? null : field.trim();

/** The note under the template name when an existing template's name was changed (the PC saves by name: a new name is a copy). */
export function templateRenameNote(editing: string | null, name: string): string {
  return editing !== null && name.trim() !== '' && name.trim() !== editing ? 'Saving under a new name creates a copy.' : '';
}
