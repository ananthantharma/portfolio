import type {NextApiRequest, NextApiResponse} from 'next';
import {getServerSession} from 'next-auth/next';
import {authOptions} from '@/lib/auth';
import clientPromise from '@/lib/mongodb';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
  }

  const session = await getServerSession(req, res, authOptions);
  if (!session?.user?.email) {
    return res.status(401).json({error: 'Unauthorized'});
  }

  const client = await clientPromise;
  const db = client.db('qt_portfolio');

  const stats: Record<string, number> = {};
  const collections = await db.listCollections().toArray();
  for (const collection of collections) {
    const name = collection.name;
    const count = await db.collection(name).countDocuments();
    stats[name] = count;
  }

  return res.status(200).json(stats);
}
