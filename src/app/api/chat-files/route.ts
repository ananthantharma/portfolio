import {NextResponse} from 'next/server';

import {bucketBase, fileRef, newObjectName} from '@/lib/chatFiles';
import {isGrantedAccount, requireUser} from '@/lib/requireUser';

export const dynamic = 'force-dynamic';

/**
 * An address to upload one chat attachment straight to storage (files can be
 * larger than a server request allows), plus the reference the chat keeps.
 */
export async function POST(req: Request) {
  const gate = await requireUser();
  if (gate.error) return gate.error;
  if (!isGrantedAccount(gate.session)) return NextResponse.json({error: 'AI features are not turned on for your account.'}, {status: 403});
  const body = await req.json().catch(() => null);
  const name = typeof body?.name === 'string' ? body.name : 'file';
  const objectName = newObjectName(gate.session.user.email as string, name);
  return NextResponse.json({
    uploadUrl: bucketBase() + objectName.split('/').map(encodeURIComponent).join('/'),
    ref: fileRef(objectName),
  });
}
