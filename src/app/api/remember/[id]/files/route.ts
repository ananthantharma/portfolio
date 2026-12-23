import mongoose from 'mongoose';
import {NextResponse} from 'next/server';

import dbConnect from '@/lib/dbConnect';
import {REMEMBER_MAX_FILES, rememberDto} from '@/lib/remember';
import {FileTooBig, formFiles, removeStored, storeFile} from '@/lib/rememberStore';
import {requireUser} from '@/lib/requireUser';
import RememberItem from '@/models/RememberItem';

export const dynamic = 'force-dynamic';

interface RouteParams {
  params: {id: string};
}

const notFound = () => NextResponse.json({success: false, error: 'Not found'}, {status: 404});

/** Add files (form field "file", repeated) to an item. */
export async function POST(req: Request, {params}: RouteParams) {
  const gate = await requireUser();
  if (gate.error) return gate.error;
  if (!mongoose.isValidObjectId(params.id)) return notFound();
  const email = gate.session.user.email as string;
  await dbConnect();
  const item = await RememberItem.findOne({_id: params.id, userEmail: email});
  if (!item) return notFound();

  let files: File[];
  try {
    files = formFiles(await req.formData());
  } catch (e) {
    if (e instanceof FileTooBig) return NextResponse.json({success: false, error: 'Each file must be 4 MB or smaller.'}, {status: 413});
    return NextResponse.json({success: false, error: 'Could not read that.'}, {status: 400});
  }
  if (files.length === 0) return NextResponse.json({success: false, error: 'No file.'}, {status: 400});
  if (item.files.length + files.length > REMEMBER_MAX_FILES) {
    return NextResponse.json({success: false, error: `At most ${REMEMBER_MAX_FILES} files.`}, {status: 400});
  }
  const stored = [];
  try {
    for (const f of files) stored.push(await storeFile(f, email, item._id as mongoose.Types.ObjectId));
    const saved = await RememberItem.findOneAndUpdate({_id: item._id, userEmail: email}, {$push: {files: {$each: stored}}}, {new: true}).lean();
    if (!saved) throw new Error('gone');
    return NextResponse.json({success: true, data: rememberDto(saved)});
  } catch (e) {
    await removeStored(stored.map(s => s.gridId));
    console.error('Remember file save failed:', e);
    return NextResponse.json({success: false, error: 'Could not save that file.'}, {status: 500});
  }
}
