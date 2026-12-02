/* eslint-disable @typescript-eslint/no-explicit-any */
import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';

import {authOptions} from '@/lib/auth';
import {DRIVE_CHUNK, driveExports, isInlineSafe} from '@/lib/driveFiles';
import {getOAuth2Client} from '@/lib/googleDrive';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * A Google Drive file, fetched by this site so the browser never has to reach Google
 * (for computers where Google Drive is blocked).
 *
 * GET /api/drive/file/<id>
 *   ?meta=1          → JSON: name, type and size of what this route serves
 *   ?format=<mime>   → Google Docs/Sheets/Slides as this type (PDF by default)
 *   ?inline=1        → show in the browser (only for types that are safe to show); otherwise it downloads
 *   Range: bytes=a-b → just that part (the app reads big files in pieces, like uploads)
 */

const API = 'https://www.googleapis.com/drive/v3/files';
const fail = (error: string, status: number) => NextResponse.json({error}, {status});

const disposition = (name: string, inline: boolean) => {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '');
  return `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
};

/** "bytes=a-b" / "bytes=a-" within a file of `total` bytes; null when absent or unusable */
function parseRange(header: string | null, total: number): {start: number; end: number} | null {
  const m = header?.match(/^bytes=(\d+)-(\d*)$/);
  if (!m || !total) return null;
  const start = Number(m[1]);
  const end = Math.min(total - 1, m[2] ? Number(m[2]) : total - 1);
  return start <= end ? {start, end} : null;
}

export async function GET(req: Request, {params}: {params: {id: string}}) {
  const session: any = await getServerSession(authOptions);
  if (!session?.user?.email) return fail('Sign in to open this file.', 401);
  if (!session.accessToken) return fail('Google Drive is not connected. Sign out and sign in with Google.', 401);
  const id = params.id;
  if (!/^[\w-]{10,200}$/.test(id)) return fail('File not found', 404);

  let token: string = session.accessToken;
  try {
    const {token: fresh} = await getOAuth2Client(session.accessToken, session.refreshToken).getAccessToken();
    if (fresh) token = fresh;
  } catch {
    // keep the session token; Google will say if it's expired
  }
  const auth = {Authorization: `Bearer ${token}`};

  const metaRes = await fetch(`${API}/${encodeURIComponent(id)}?fields=id,name,mimeType,size,webViewLink&supportsAllDrives=true`, {headers: auth, cache: 'no-store'});
  if (metaRes.status === 404) return fail('This file is no longer in your Google Drive.', 404);
  if (metaRes.status === 401 || metaRes.status === 403) return fail('Google Drive refused access. Sign out and sign in with Google again.', 403);
  if (!metaRes.ok) return fail(`Google Drive could not find the file (${metaRes.status}).`, 502);
  const meta = await metaRes.json();
  const search = new URL(req.url).searchParams;

  // Google Docs, Sheets, Slides and Drawings have no file of their own: export them
  const exportable = driveExports(meta.mimeType);
  const isGoogleType = String(meta.mimeType || '').startsWith('application/vnd.google-apps');
  if (isGoogleType && !exportable) return fail('This kind of Google item can only be opened in Google Drive.', 415);
  const wanted = search.get('format');
  const target = exportable ? exportable.find(e => e.mime === wanted) || exportable[0] : null;
  const name: string = target && !meta.name.toLowerCase().endsWith(`.${target.ext}`) ? `${meta.name}.${target.ext}` : meta.name;
  const type: string = target ? target.mime : meta.mimeType || 'application/octet-stream';

  if (search.get('meta') === '1') {
    return NextResponse.json({
      id: meta.id,
      name,
      mimeType: type,
      size: target ? null : Number(meta.size) || 0,
      exported: !!target,
      formats: exportable?.map(e => ({mime: e.mime, ext: e.ext})) || [],
      driveLink: meta.webViewLink || '',
      chunk: DRIVE_CHUNK,
    });
  }

  const inline = search.get('inline') === '1' && isInlineSafe(type);
  const headers: Record<string, string> = {
    // Anything not safe to show is sent as a plain download
    'Content-Type': isInlineSafe(type) ? type : 'application/octet-stream',
    'Content-Disposition': disposition(name, inline),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, max-age=300',
    'Accept-Ranges': 'bytes',
  };

  try {
    if (target) {
      // Exports can't be fetched in parts, so make the whole PDF (Google caps exports at 10 MB) and send the part asked for
      const res = await fetch(`${API}/${encodeURIComponent(id)}/export?mimeType=${encodeURIComponent(target.mime)}`, {headers: auth, cache: 'no-store'});
      if (!res.ok) return fail(`Google Drive could not convert this file (${res.status}).`, 502);
      const all = Buffer.from(await res.arrayBuffer());
      const range = parseRange(req.headers.get('range'), all.length);
      if (range) {
        const part = all.subarray(range.start, range.end + 1);
        return new NextResponse(part as unknown as BodyInit, {
          status: 206,
          headers: {...headers, 'Content-Range': `bytes ${range.start}-${range.end}/${all.length}`, 'Content-Length': String(part.length)},
        });
      }
      return new NextResponse(all as unknown as BodyInit, {headers: {...headers, 'Content-Length': String(all.length)}});
    }

    // Regular files: pass the byte range straight through to Google and stream it back
    const total = Number(meta.size) || 0;
    const range = parseRange(req.headers.get('range'), total);
    const res = await fetch(`${API}/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, {
      headers: range ? {...auth, Range: `bytes=${range.start}-${range.end}`} : auth,
      cache: 'no-store',
    });
    if (!res.ok || !res.body) return fail(`Could not get this file from Google Drive (${res.status}).`, 502);
    const out: Record<string, string> = {...headers};
    const length = res.headers.get('content-length');
    if (length) out['Content-Length'] = length;
    if (res.status === 206) out['Content-Range'] = res.headers.get('content-range') || `bytes ${range?.start}-${range?.end}/${total}`;
    return new Response(res.body, {status: res.status === 206 ? 206 : 200, headers: out});
  } catch (error) {
    console.error('Drive file proxy error:', error);
    return fail('Could not get this file from Google Drive.', 502);
  }
}
