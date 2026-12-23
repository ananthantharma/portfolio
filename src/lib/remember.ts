/**
 * Remember: things parked quickly (a few words, pictures, any file) to sort later.
 * Shared by the website window and the phone app, which syncs with it.
 */

export const REMEMBER_MAX_TEXT = 20000;
/** Under Vercel's 4.5 MB request limit. The phone shrinks its pictures well below this. */
export const REMEMBER_MAX_FILE = 4 * 1024 * 1024;
export const REMEMBER_MAX_FILES = 10;

export interface RememberFileDto {
  id: string;
  name: string;
  mime: string;
  size: number;
}

export interface RememberDto {
  id: string;
  clientId: string | null;
  text: string;
  files: RememberFileDto[];
  createdAt: string;
  updatedAt: string;
}

export function cleanRememberText(v: unknown): string {
  if (typeof v !== 'string') return '';
  return v.replace(/\r\n?/g, '\n').trim().slice(0, REMEMBER_MAX_TEXT);
}

/** The phone's own id for an item, so a retried upload doesn't make a second copy. */
export function cleanClientId(v: unknown): string | null {
  return typeof v === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(v) ? v : null;
}

export function cleanFileName(v: unknown): string {
  const raw = typeof v === 'string' ? v : '';
  // eslint-disable-next-line no-control-regex
  const base = (raw.split(/[\\/]/).pop() || '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return base.slice(0, 200) || 'file';
}

/** Types the browser may show in place. Anything else (HTML, SVG, scripts…) is sent as a download. */
export function opensInline(mime: string): boolean {
  return ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf'].includes(mime);
}

interface RememberDoc {
  _id: {toString(): string};
  clientId?: string | null;
  text?: string;
  files?: Array<{_id: {toString(): string}; name: string; mime: string; size: number}>;
  createdAt: Date;
  updatedAt: Date;
}

export function rememberDto(d: RememberDoc): RememberDto {
  return {
    id: d._id.toString(),
    clientId: d.clientId ?? null,
    text: d.text ?? '',
    files: (d.files ?? []).map(f => ({id: f._id.toString(), name: f.name, mime: f.mime, size: f.size})),
    createdAt: new Date(d.createdAt).toISOString(),
    updatedAt: new Date(d.updatedAt).toISOString(),
  };
}
