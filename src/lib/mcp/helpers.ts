/* eslint-disable @typescript-eslint/no-explicit-any */
// Shared pieces for the MCP tools: argument readers, name matching, errors.
import mongoose from 'mongoose';

import NoteCategory from '@/models/NoteCategory';
import NoteSection from '@/models/NoteSection';

/** A problem the AI should see and can fix (wrong name, missing field…). */
export class ToolError extends Error {}

export type Args = Record<string, unknown>;
export interface ToolResult {
  text: string;
  /** One line for the activity log */
  summary: string;
}
export interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: {readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean};
  run: (args: Args, userEmail: string) => Promise<ToolResult>;
}

// ── Reading arguments ─────────────────────────────────────────────────────────
export const str = (a: Args, key: string, {required = false, max = 2000} = {}) => {
  const v = a[key];
  if (v === undefined || v === null || v === '') {
    if (required) throw new ToolError(`"${key}" is required.`);
    return '';
  }
  if (typeof v !== 'string') throw new ToolError(`"${key}" must be text.`);
  return v.trim().slice(0, max);
};
export const num = (a: Args, key: string, fallback: number, min: number, max: number) => {
  const v = Number(a[key]);
  return Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
};
export const idOf = (a: Args, key: string) => {
  const v = str(a, key, {required: true, max: 40});
  if (!mongoose.isValidObjectId(v)) throw new ToolError(`"${key}" is not a valid id. Use an id returned by another tool.`);
  return v;
};

// ── Finding notebooks, sections and pages by name ─────────────────────────────
export type Named = {_id: any; name: string};
/** By id, exact name (any case), or a unique partial match; otherwise a helpful error listing the choices. */
export function pick<T extends Named>(list: T[], want: string, what: string): T {
  const w = want.trim().toLowerCase();
  const byId = list.find(x => String(x._id) === want.trim());
  if (byId) return byId;
  const exact = list.filter(x => x.name.trim().toLowerCase() === w);
  if (exact.length === 1) return exact[0];
  const partial = list.filter(x => x.name.toLowerCase().includes(w));
  if (partial.length === 1) return partial[0];
  const options = (partial.length ? partial : list).slice(0, 40).map(x => `"${x.name}"`);
  throw new ToolError(
    partial.length > 1 ? `More than one ${what} matches "${want}": ${options.join(', ')}. Be more specific.` : `No ${what} called "${want}". ${list.length ? `Choices: ${options.join(', ')}.` : `There are no ${what}s yet.`}`,
  );
}

export const KIND_LABEL: Record<string, string> = {vendor: 'vendor', project: 'project', people: 'person', standard: 'notebook'};

/** Every project, vendor and person page (sections of those notebooks). */
export async function profilePages(userEmail: string) {
  const books = await NoteCategory.find({userEmail, kind: {$in: ['vendor', 'project', 'people']}})
    .select('name kind')
    .lean();
  const kind = new Map(books.map(b => [String(b._id), b.kind as string]));
  const sections = await NoteSection.find({userEmail, categoryId: {$in: books.map(b => b._id)}})
    .select('name categoryId')
    .lean();
  return sections.map(s => ({_id: s._id, name: s.name, kind: kind.get(String(s.categoryId)) || 'vendor'}));
}

