import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';

import {authOptions} from '@/lib/auth';
import dbConnect from '@/lib/dbConnect';
import {readLinkable} from '@/lib/taskLists';

export const dynamic = 'force-dynamic';

// Every vendor, project and person the user has: the sections of those notebooks
export async function GET() {
  const session = await getServerSession(authOptions);
  const userEmail = session?.user?.email;
  if (!userEmail) return NextResponse.json({error: 'Unauthorized'}, {status: 401});

  try {
    await dbConnect();
    return NextResponse.json({success: true, data: await readLinkable(userEmail)});
  } catch (error) {
    console.error('Vendor list error:', error);
    return NextResponse.json({error: 'Failed to load vendors'}, {status: 500});
  }
}
