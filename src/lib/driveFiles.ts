// Shared by the browser and the server: how Drive files are served through this site
// (so they open on computers where Google Drive itself is blocked).

/** Size of each piece the browser asks for; stays under the hosting response limit. */
export const DRIVE_CHUNK = 4 * 1024 * 1024;

const PDF = {mime: 'application/pdf', ext: 'pdf'};
const EXPORTS: Record<string, {mime: string; ext: string}[]> = {
  'application/vnd.google-apps.document': [PDF, {mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: 'docx'}],
  'application/vnd.google-apps.spreadsheet': [PDF, {mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: 'xlsx'}],
  'application/vnd.google-apps.presentation': [PDF, {mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ext: 'pptx'}],
  'application/vnd.google-apps.drawing': [PDF, {mime: 'image/png', ext: 'png'}],
};

/** What a Google Docs/Sheets/Slides/Drawing can be turned into (first = default); null for regular files. */
export const driveExports = (mime?: string) => (mime && EXPORTS[mime]) || null;

/**
 * Types that are safe to show inside this site. Anything else (HTML, SVG, scripts, Office files…) is only
 * ever downloaded, so a file in Drive can't run code on this site.
 */
export function isInlineSafe(mime?: string) {
  const m = (mime || '').toLowerCase().split(';')[0].trim();
  return (
    m === 'application/pdf' ||
    m === 'text/plain' ||
    m === 'text/csv' ||
    /^image\/(png|jpe?g|gif|webp|avif|bmp)$/.test(m) ||
    /^(video|audio)\/[\w.+-]+$/.test(m)
  );
}

/** The Drive file id inside a Google Drive / Docs link, if there is one. */
export function driveIdOf(link?: string | null): string | null {
  if (!link) return null;
  try {
    const url = new URL(link);
    if (!/(^|\.)(drive|docs)\.google\.com$/.test(url.hostname)) return null;
    if (/\/folders\//.test(url.pathname)) return null;
    const fromPath = url.pathname.match(/\/d\/([\w-]{10,})/)?.[1];
    const fromQuery = url.searchParams.get('id');
    const id = fromPath || fromQuery;
    return id && /^[\w-]{10,200}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** This site's viewer for a Drive file. */
export const driveViewPath = (id: string) => `/drive/view/${encodeURIComponent(id)}`;

/** The file itself, through this site (`inline` shows safe types in the browser). Fine for small files like images. */
export const driveFilePath = (id: string, inline = false) => `/api/drive/file/${encodeURIComponent(id)}${inline ? '?inline=1' : ''}`;

/** Where "open" should go: this site's viewer for Drive files, the link itself for anything else. */
export function openLink(link?: string | null, fileId?: string | null): string {
  const id = fileId || driveIdOf(link);
  return id ? driveViewPath(id) : link || '';
}
