// Pure helpers of the attack shape editor. The server's form decides everything (fields, ranges, presets, hints);
// nothing here knows a rule. The server cleans the spec on save (clamps, odd widths...), as the PC dialog does.
import type { AttackShape, ShapeField, ShapeForm, ShapeKind } from '../api/attackForm';

export const kindOf = (form: ShapeForm, spec: AttackShape): ShapeKind | undefined => form.kinds.find((k) => k.key === spec.tipo);

/** Choosing a TYPE: the form's base spec, then that type's preset (the PC's `_preset`). */
export function applyKind(form: ShapeForm, kind: string): AttackShape {
  const k = form.kinds.find((x) => x.key === kind);
  return { ...form.spec, ...(k?.preset ?? {}), tipo: kind };
}

/** Turning the attack ON: the first type's preset. */
export const firstSpec = (form: ShapeForm): AttackShape => applyKind(form, form.kinds[0]?.key ?? '');

/** The fields shown: the chosen type's own (`kinds[].fields`), or all of them under ALL OPTIONS. */
export function visibleFields(form: ShapeForm, spec: AttackShape, all: boolean): ShapeField[] {
  if (all) return form.fields;
  const shown = new Set(kindOf(form, spec)?.fields ?? form.fields.map((f) => f.key));
  return form.fields.filter((f) => shown.has(f.key));
}

/** ALL OPTIONS starts on when a stored value differs from its type's preset on a field the type does not show. */
export function startsOnAll(form: ShapeForm, spec: AttackShape | null): boolean {
  if (!spec) return false;
  const k = kindOf(form, spec);
  if (!k) return false;
  return Object.entries(k.preset).some(([key, v]) => !k.fields.includes(key) && key in spec && spec[key] !== v);
}

/** A number field after ± one step (the field's own step), kept inside its min/max. */
export function stepNumber(field: Extract<ShapeField, { kind: 'number' }>, value: number, dir: 1 | -1): number {
  return Math.max(field.min, Math.min(field.max, value + dir * field.step));
}

/** The stored attack of a die / NPC attack as an editable spec (null = not an attack). */
export const shapeOrNull = (v: unknown): AttackShape | null =>
  v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v as object).length ? (v as AttackShape) : null;

/** The choice chip text, as the PC combo shows it. */
export const choiceLabel = (key: string, label: string): string => (label.toUpperCase() !== key ? `${key} — ${label}` : key);
