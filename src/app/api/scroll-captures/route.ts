/* eslint-disable @typescript-eslint/no-explicit-any */
// Scroll captures kept in Google Drive: "Scroll captures/<capture>/<capture>.pdf".
// Every change here is limited to things inside that folder.
import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';

import {authOptions} from '@/lib/auth';
import {ensureFolder} from '@/lib/googleDrive';
import {getGoogleDrive} from '@/lib/googleTokens';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const ROOT = 'Scroll captures';
const FOLDER = 'application/vnd.google-apps.folder';
const FIELDS = 'id, name, mimeType, size, createdTime, modifiedTime, webViewLink, parents';
const ID = /^[A-Za-z0-9_-]{5,200}$/;

async function client() {
  const session: any = await getServerSession(authOptions);
  if (!session?.user?.email) return null;
  return getGoogleDrive(session);
}

async function listAll(drive: any, q: string, orderBy = 'createdTime desc') {
  const out: any[] = [];
  let pageToken: string | undefined;
  do {
    const res = await drive.files.list({q, fields: `nextPageToken, files(${FIELDS})`, orderBy, pageSize: 1000, pageToken, spaces: 'drive'});
    out.push(...(res.data.files || []));
    pageToken = res.data.nextPageToken || undefined;
  } while (pageToken);
  return out;
}

/** Is this file or folder inside "Scroll captures" (directly, or one level down)? */
async function belongs(drive: any, rootId: string, id: string) {
  const {data} = await drive.files.get({fileId: id, fields: 'id, name, mimeType, parents'});
  const parents: string[] = data.parents || [];
  if (parents.includes(rootId)) return data;
  for (const p of parents) {
    const {data: parent} = await drive.files.get({fileId: p, fields: 'parents'});
    if ((parent.parents || []).includes(rootId)) return data;
  }
  return null;
}

const fail = (e: any, fallback: string) => {
  const status = e?.code === 403 || e?.response?.status === 403 ? 403 : e?.code === 404 || e?.response?.status === 404 ? 404 : 500;
  return NextResponse.json({error: status === 403 ? 'Google Drive refused. Sign out and in again.' : e?.message || fallback}, {status});
};

/** All captures, newest first, each with the files inside it. */
export async function GET() {
  const drive = await client();
  if (!drive) return NextResponse.json({error: 'Sign in with Google to see your captures'}, {status: 401});
  try {
    const rootId = await ensureFolder(drive, ROOT);
    const top = await listAll(drive, `'${rootId}' in parents and trashed = false`);
    const folders = top.filter(f => f.mimeType === FOLDER);
    const children: Record<string, any[]> = {};
    for (let i = 0; i < folders.length; i += 40) {
      const chunk = folders.slice(i, i + 40);
      const q = `(${chunk.map(f => `'${f.id}' in parents`).join(' or ')}) and trashed = false`;
      for (const f of await listAll(drive, q, 'name')) for (const p of f.parents || []) (children[p] ||= []).push(f);
    }
    const file = (f: any) => ({id: f.id, name: f.name, mimeType: f.mimeType, size: Number(f.size || 0), createdTime: f.createdTime, modifiedTime: f.modifiedTime, webViewLink: f.webViewLink});
    const captures = [
      ...folders.map(f => {
        const files = (children[f.id] || []).filter(c => c.mimeType !== FOLDER).map(file);
        return {id: f.id, kind: 'folder', name: f.name, createdTime: f.createdTime, modifiedTime: f.modifiedTime, webViewLink: f.webViewLink, files, size: files.reduce((s: number, x: any) => s + x.size, 0)};
      }),
      // Files saved straight into "Scroll captures" (older saves) show as captures of their own
      ...top.filter(f => f.mimeType !== FOLDER).map(f => ({id: f.id, kind: 'file', name: f.name.replace(/\.[^.]+$/, ''), createdTime: f.createdTime, modifiedTime: f.modifiedTime, webViewLink: f.webViewLink, files: [file(f)], size: Number(f.size || 0)})),
    ].sort((a, b) => String(b.createdTime).localeCompare(String(a.createdTime)));
    return NextResponse.json({success: true, rootId, captures});
  } catch (e) {
    return fail(e, 'Could not list your captures');
  }
}

/** Make the folder for a new capture: {action: 'create', name}. */
export async function POST(req: Request) {
  const drive = await client();
  if (!drive) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  try {
    const {action, name} = await req.json();
    if (action !== 'create' || typeof name !== 'string' || !name.trim()) return NextResponse.json({error: 'Give the capture a name'}, {status: 400});
    const rootId = await ensureFolder(drive, ROOT);
    const {data} = await drive.files.create({requestBody: {name: name.trim().slice(0, 200), mimeType: FOLDER, parents: [rootId]}, fields: 'id, name, webViewLink'});
    return NextResponse.json({success: true, folder: data});
  } catch (e) {
    return fail(e, 'Could not make the capture folder');
  }
}

/** Rename a capture (its folder and the files named after it) or a single file: {id, name}. */
export async function PATCH(req: Request) {
  const drive = await client();
  if (!drive) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  try {
    const {id, name} = await req.json();
    const next = typeof name === 'string' ? name.trim().replace(/[\\/]+/g, '-').slice(0, 200) : '';
    if (typeof id !== 'string' || !ID.test(id) || !next) return NextResponse.json({error: 'Give it a name'}, {status: 400});
    const rootId = await ensureFolder(drive, ROOT);
    const item = await belongs(drive, rootId, id);
    if (!item) return NextResponse.json({error: 'That is not one of your scroll captures'}, {status: 404});

    if (item.mimeType === FOLDER) {
      await drive.files.update({fileId: id, requestBody: {name: next}});
      // Files that carry the capture's name follow it ("old.pdf" → "new.pdf")
      for (const f of await listAll(drive, `'${id}' in parents and trashed = false`, 'name')) {
        const ext = f.name.match(/\.[^.]+$/)?.[0] || '';
        const base = f.name.slice(0, f.name.length - ext.length);
        // "old.pdf" → "new.pdf", and the parts saved along the way: "old – part 2.pdf" → "new – part 2.pdf"
        if (base === item.name) await drive.files.update({fileId: f.id, requestBody: {name: next + ext}});
        else if (base.startsWith(`${item.name} – part `)) await drive.files.update({fileId: f.id, requestBody: {name: next + base.slice(item.name.length) + ext}});
      }
    } else {
      const ext = item.name.match(/\.[^.]+$/)?.[0] || '';
      await drive.files.update({fileId: id, requestBody: {name: next.toLowerCase().endsWith(ext.toLowerCase()) ? next : next + ext}});
    }
    return NextResponse.json({success: true});
  } catch (e) {
    return fail(e, 'Could not rename it');
  }
}

/** Move a capture (or one of its files) to the Drive trash: ?id=… */
export async function DELETE(req: Request) {
  const drive = await client();
  if (!drive) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  try {
    const id = new URL(req.url).searchParams.get('id') || '';
    if (!ID.test(id)) return NextResponse.json({error: 'Missing id'}, {status: 400});
    const rootId = await ensureFolder(drive, ROOT);
    if (!(await belongs(drive, rootId, id))) return NextResponse.json({error: 'That is not one of your scroll captures'}, {status: 404});
    await drive.files.update({fileId: id, requestBody: {trashed: true}});
    return NextResponse.json({success: true});
  } catch (e) {
    return fail(e, 'Could not delete it');
  }
}
