import {put} from '@vercel/blob';
import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';

import {authOptions} from '@/lib/auth';
import {isGrantedAccount} from '@/lib/requireUser';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  const session = await getServerSession(authOptions);
  if (!session || !session.user) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  if (!isGrantedAccount(session)) {
    return NextResponse.json({error: 'Uploads are not turned on for your account.'}, {status: 403});
  }

  const {searchParams} = new URL(request.url);
  const filename = searchParams.get('filename');

  if (!filename || !request.body) {
    return NextResponse.json({error: 'No filename or body provided'}, {status: 400});
  }

  try {
    const blob = await put(filename, request.body, {
      access: 'public',
      addRandomSuffix: true,
    });

    return NextResponse.json(blob);
  } catch (error) {
    console.error('Vercel Blob Upload Error:', error);
    const isSetUp = !!process.env.BLOB_READ_WRITE_TOKEN;
    return NextResponse.json({error: isSetUp ? 'Blob storage didn’t take the file. Try again, or keep it somewhere else.' : 'Blob storage isn’t set up for this site. Choose another place for the file.'}, {status: isSetUp ? 502 : 503});
  }
}
