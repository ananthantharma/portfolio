import {NextRequest, NextResponse} from 'next/server';
import {randomUUID} from 'crypto';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth';
import clientPromise from '@/lib/mongodb';

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }

  const body = await req.json().catch(() => ({}));
  const to = typeof body.to === 'string' && body.to.startsWith('/') ? body.to : '/dashboard';
  const code = randomUUID();

  const client = await clientPromise;
  const db = client.db('qt_portfolio');
  // Store only a code-to-user mapping. No cookie value is ever written to
  // the DB, so there is nothing raw to steal if the collection leaks.
  await db.collection('mobile_auth').insertOne({
    code,
    userId: session.user.id,
    userEmail: session.user.email,
    createdAt: new Date(),
  });
  await db
    .collection('mobile_auth')
    .deleteMany({createdAt: {$lt: new Date(Date.now() - 15 * 60 * 1000)}});

  return NextResponse.json({code, to});
}
