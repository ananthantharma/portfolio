import mongoose from 'mongoose';
import {NextResponse} from 'next/server';

import dbConnect from '@/lib/dbConnect';
import {cleanRememberText, rememberDto} from '@/lib/remember';
import {removeStored} from '@/lib/rememberStore';
import {requireUser} from '@/lib/requireUser';
import RememberItem from '@/models/RememberItem';

export const dynamic = 'force-dynamic';

interface RouteParams {
  params: {id: string};
}

const notFound = () => NextResponse.json({success: false, error: 'Not found'}, {status: 404});

/** Change the words. */
export async function PATCH(req: Request, {params}: RouteParams) {
  const gate = await requireUser();
  if (gate.error) return gate.error;
  if (!mongoose.isValidObjectId(params.id)) return notFound();
  await dbConnect();
  const body = await req.json().catch(() => ({}));
  const item = await RememberItem.findOneAndUpdate(
    {_id: params.id, userEmail: gate.session.user.email},
    {$set: {text: cleanRememberText(body?.text)}},
    {new: true},
  ).lean();
  return item ? NextResponse.json({success: true, data: rememberDto(item)}) : notFound();
}

/** Remove an item and its files. Removing one that is already gone succeeds (the phone retries). */
export async function DELETE(_req: Request, {params}: RouteParams) {
  const gate = await requireUser();
  if (gate.error) return gate.error;
  if (!mongoose.isValidObjectId(params.id)) return notFound();
  await dbConnect();
  const email = gate.session.user.email;
  const item = await RememberItem.findOne({_id: params.id}).lean();
  if (item && item.userEmail !== email) return notFound();
  if (item) {
    await RememberItem.deleteOne({_id: params.id, userEmail: email});
    await removeStored(item.files.map(f => f.gridId));
  }
  return NextResponse.json({success: true});
}
