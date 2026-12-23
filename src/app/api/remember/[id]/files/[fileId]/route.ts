import mongoose from 'mongoose';
import {NextResponse} from 'next/server';

import dbConnect from '@/lib/dbConnect';
import {opensInline, rememberDto} from '@/lib/remember';
import {rememberBucket, removeStored} from '@/lib/rememberStore';
import {requireUser} from '@/lib/requireUser';
import RememberItem from '@/models/RememberItem';

export const dynamic = 'force-dynamic';

interface RouteParams {
  params: {id: string; fileId: string};
}

const notFound = () => NextResponse.json({success: false, error: 'Not found'}, {status: 404});

async function owned(params: RouteParams['params'], email: string) {
  if (!mongoose.isValidObjectId(params.id) || !mongoose.isValidObjectId(params.fileId)) return null;
  await dbConnect();
  const item = await RememberItem.findOne({_id: params.id, userEmail: email}).lean();
  const file = item?.files.find(f => f._id.toString() === params.fileId);
  return item && file ? {item, file} : null;
}

/** The file itself. Only plain pictures and PDFs open in place; anything else downloads. */
export async function GET(_req: Request, {params}: RouteParams) {
  const gate = await requireUser();
  if (gate.error) return gate.error;
  const found = await owned(params, gate.session.user.email as string);
  if (!found) return notFound();
  const {file} = found;
  const bucket = await rememberBucket();
  const chunks: Buffer[] = [];
  try {
    for await (const c of bucket.openDownloadStream(new mongoose.Types.ObjectId(String(file.gridId)))) chunks.push(c as Buffer);
  } catch {
    return notFound();
  }
  const body = Buffer.concat(chunks);
  const inline = opensInline(file.mime);
  const ascii = file.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '');
  return new Response(body as unknown as BodyInit, {
    headers: {
      'Content-Type': inline ? file.mime : 'application/octet-stream',
      'Content-Length': String(body.length),
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': 'sandbox; default-src none; img-src data:; style-src unsafe-inline',
      'Cache-Control': 'private, max-age=86400',
    },
  });
}

export async function DELETE(_req: Request, {params}: RouteParams) {
  const gate = await requireUser();
  if (gate.error) return gate.error;
  const email = gate.session.user.email as string;
  const found = await owned(params, email);
  if (!found) return notFound();
  const saved = await RememberItem.findOneAndUpdate({_id: params.id, userEmail: email}, {$pull: {files: {_id: found.file._id}}}, {new: true}).lean();
  await removeStored([found.file.gridId]);
  return saved ? NextResponse.json({success: true, data: rememberDto(saved)}) : notFound();
}
