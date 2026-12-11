// Typed calls to the DOCUMENTS endpoints of the phone service. No rule lives here: the PC's documents
// logic decides who may open / create / edit / delete / see history or trash, and answers 403 forbidden /
// 400 invalid with a player-facing message that the screens show as is.
import { authed, LshError } from './client';
import { messages as texts } from './messages';
import { useSession } from '../store/session';

/** One row of the list (and of the trash, which also has `deleted_at`). */
export type DocumentRow = {
  id: number; title: string; doc_type: string; division: string; clearance: number;
  template_name?: string | null; template_number?: number | null; updated_at?: string; legacy_name?: string | null;
  deleted_at?: string; [extra: string]: any;
};
/** The open document: the row plus its text and dates. */
export type DocumentFull = DocumentRow & { body: string; created_at?: string; updated_by?: number | null; updated_by_name?: string | null };
export type DocumentList = { documents: DocumentRow[]; can_manage_templates: boolean; is_admin: boolean };
export type TypedField = { key: string; label: string; kind: string; default: string | number | null };
export type DocumentForm = {
  doc_types: string[]; divisions: string[]; clearance_max: number; default_clearance: number;
  typed_fields: Record<string, TypedField[]>; ranks: string[];
};
export type NewDocument = {
  title: string; doc_type: string; division: string; clearance: number; body: string; extra: Record<string, string>;
};
export type DocumentEdit = {
  title: string; body: string; clearance: number; created_at: string | null; expected_updated_at: string | null;
};
export type EditResult = { overwritten: string | null; notice: string | null };
export type HistoryRow = { id: number; title: string; changed_by: number | null; changed_by_name?: string | null; changed_at: string };

function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<any> {
  const cur = useSession.getState().current;
  if (!cur) return Promise.reject(new LshError('unauthorized', texts.unauthorized));
  return authed(cur.game, cur.token, method, path, body);
}

export async function list(q: string, type: string): Promise<DocumentList> {
  const params: string[] = [];
  if (q.trim()) params.push(`q=${encodeURIComponent(q.trim())}`);
  if (type) params.push(`type=${encodeURIComponent(type)}`);
  return call('GET', params.length ? `docs?${params.join('&')}` : 'docs');
}

export async function form(): Promise<DocumentForm> {
  return call('GET', 'docs/form');
}

export async function get(id: number): Promise<DocumentFull> {
  return (await call('GET', `docs/${id}`)).document;
}

/** Returns the new document's id. */
export async function create(values: NewDocument): Promise<number> {
  return (await call('POST', 'docs', values)).id;
}

export async function update(id: number, values: DocumentEdit): Promise<EditResult> {
  return call('PUT', `docs/${id}`, values);
}

export async function remove(id: number): Promise<void> {
  await call('DELETE', `docs/${id}`);
}

export async function history(id: number): Promise<HistoryRow[]> {
  return (await call('GET', `docs/${id}/history`)).history;
}

export async function trash(): Promise<DocumentRow[]> {
  return (await call('GET', 'docs/trash')).documents;
}

/** false: it was no longer in the trash. */
export async function restore(id: number): Promise<boolean> {
  return (await call('POST', `docs/trash/${id}/restore`)).restored;
}

// ------------------------------------------------------------------ templates
export type TemplateField = {
  key: string; label: string; type: string; required: boolean; default: string | number | null;
  options: string[]; indent: number;
};
export type Template = { name: string; doc_type: string; fields: Partial<TemplateField>[]; body_pattern: string; [extra: string]: any };
export type TemplateFormSpec = TemplateField & { min: number | null; max: number | null };
export type TemplateForm = {
  doc_type: string; divisions: string[]; default_division: string; clearance_max: number; default_clearance: number;
  timestamp: string; fields: TemplateFormSpec[];
};
export type FromTemplate = { title: string; division: string; clearance: number; timestamp: string; values: Record<string, string | number> };
export type TemplateSave = { doc_type: string; fields: Partial<TemplateField>[]; body_pattern: string };

const tpl = (name: string) => `templates/${encodeURIComponent(name)}`;

export async function templates(): Promise<Template[]> {
  return (await call('GET', 'templates')).templates;
}

export async function templateForm(name: string): Promise<TemplateForm> {
  return call('GET', `${tpl(name)}/form`);
}

/** Returns the new document's id. */
export async function createFromTemplate(name: string, values: FromTemplate): Promise<number> {
  return (await call('POST', `${tpl(name)}/documents`, values)).id;
}

export async function saveTemplate(name: string, values: TemplateSave): Promise<number> {
  return (await call('PUT', tpl(name), values)).id;
}

/** false: it was already gone. */
export async function deleteTemplate(name: string): Promise<boolean> {
  return (await call('DELETE', tpl(name))).deleted;
}
