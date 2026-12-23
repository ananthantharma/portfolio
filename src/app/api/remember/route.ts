import mongoose from 'mongoose';
import {NextResponse} from 'next/server';

import dbConnect from '@/lib/dbConnect';
import {cleanClientId, cleanRememberText, REMEMBER_MAX_FILES, rememberDto} from '@/lib/remember';
import {FileTooBig, formFiles, removeStored, storeFile} from '@/lib/rememberStore';
import {requireUser} from '@/lib/requireUser';
import RememberItem from '@/models/RememberItem';

export const dynamic = 'force-dynamic';

/** Everything parked, newest first. */
export async function GET() {
  const gate = await requireUser();
  if (gate.error) return gate.error;
  await dbConnect();
  const items = await RememberItem.find({userEmail: gate.session.user.email}).sort({createdAt: -1}).limit(1000).lean();
  return NextResponse.json({success: true, data: items.map(rememberDto)});
}

/**
 * Park something: JSON {text} or a form with text, files ("file", repeated) and the phone's clientId.
 * A clientId already used returns that item, so the phone can safely retry.
 */
export async function POST(req: Request) {
  const gate = await requireUser();
  if (gate.error) return gate.error;
  const email = gate.session.user.email as string;
  await dbConnect();

  let text = '';
  let clientId: string | null = null;
  let files: File[] = [];
  try {
    if ((req.headers.get('content-type') || '').includes('multipart/form-data')) {
      const form = await req.formData();
      text = cleanRememberText(form.get('text'));
      clientId = cleanClientId(form.get('clientId'));
      files = formFiles(form);
    } else {
      const body = await req.json().catch(() => ({}));
      text = cleanRememberText(body?.text);
      clientId = cleanClientId(body?.clientId);
    }
  } catch (e) {
    if (e instanceof FileTooBig) return NextResponse.json({success: false, error: 'Each file must be 4 MB or smaller.'}, {status: 413});
    return NextResponse.json({success: false, error: 'Could not read that.'}, {status: 400});
  }
  if (!text && files.length === 0) return NextResponse.json({success: false, error: 'Add some words or a file.'}, {status: 400});
  if (files.length > REMEMBER_MAX_FILES) return NextResponse.json({success: false, error: `At most ${REMEMBER_MAX_FILES} files.`}, {status: 400});

  if (clientId) {
    const existing = await RememberItem.findOne({userEmail: email, clientId}).lean();
    if (existing) return NextResponse.json({success: true, data: rememberDto(existing)}, {status: 200});
  }

  const id = new mongoose.Types.ObjectId();
  const stored = [];
  try {
    for (const f of files) stored.push(await storeFile(f, email, id));
    const item = await RememberItem.create({_id: id, userEmail: email, clientId, text, files: stored});
    return NextResponse.json({success: true, data: rememberDto(item)}, {status: 201});
  } catch (e) {
    await removeStored(stored.map(s => s.gridId));
    // Two copies of the same retry at once: the other one won
    const again = clientId ? await RememberItem.findOne({userEmail: email, clientId}).lean() : null;
    if (again) return NextResponse.json({success: true, data: rememberDto(again)}, {status: 200});
    console.error('Remember save failed:', e);
    return NextResponse.json({success: false, error: 'Could not save that.'}, {status: 500});
  }
}
