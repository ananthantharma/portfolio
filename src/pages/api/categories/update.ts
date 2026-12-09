import type {NextApiRequest, NextApiResponse} from 'next';
import {getServerSession} from 'next-auth/next';
import {authOptions} from '@/lib/auth';
import {checkRateLimit, getClientIp} from '@/lib/rate-limit';
import clientPromise from '@/lib/mongodb';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'PUT') {
    res.setHeader('Allow', ['PUT']);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
  }

  const session = await getServerSession(req, res, authOptions);
  if (!session?.user?.email) {
    return res.status(401).json({error: 'Unauthorized'});
  }
  const rl = checkRateLimit(`categories-update:${getClientIp(req)}`, 30, 60_000);
  if (rl.limited) {
    return res.status(429).json({error: 'Too many requests. Please try again shortly.'});
  }

  const {oldCategory, newCategory} = req.body || {};
  if (!oldCategory || !newCategory || oldCategory === newCategory) {
    return res.status(400).json({error: 'oldCategory and newCategory are required and must differ'});
  }

  const client = await clientPromise;
  const db = client.db('qt_portfolio');

  // Scope to the signed-in user's own bookmarks — the old version renamed
  // categories on every user's bookmarks.
  const result = await db
    .collection('bookmarks')
    .updateMany({userEmail: session.user.email, category: oldCategory}, {$set: {category: newCategory}});

  return res.status(200).json({matched: result.matchedCount, modified: result.modifiedCount});
}
