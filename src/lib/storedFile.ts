import {isInlineSafe} from '@/lib/driveFiles';

/**
 * How a file that is kept here is handed out. Only kinds that are safe to show open in the browser: a web page,
 * a drawing (SVG) or anything else is downloaded, so nothing in a file ever runs on this site.
 */
export function fileHeaders(name: string, type?: string | null, isShown = true): Record<string, string> {
  const kind = /^[\w.+-]+\/[\w.+-]+(;[\x20-\x7e]*)?$/.test(type || '') ? (type as string) : 'application/octet-stream';
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '');
  return {
    'Content-Disposition': `${isShown && isInlineSafe(kind) ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    // Not another kind than the one that was checked
    'X-Content-Type-Options': 'nosniff',
    'Content-Type': kind,
  };
}

/** A file kept as text ("data:image/png;base64,…"), or null when that isn't one. */
export function fromDataUrl(value: unknown) {
  if (typeof value !== 'string' || !value.startsWith('data:')) return null;
  const start = value.indexOf(',');
  const [, type] = value.slice(0, start).match(/^data:(.*);base64$/) || [];
  return type === undefined ? null : {data: Buffer.from(value.slice(start + 1), 'base64'), type};
}
