import type {NextApiRequest, NextApiResponse} from 'next';
import {getServerSession} from 'next-auth/next';
import {authOptions} from '@/lib/auth';
import {checkRateLimit, getClientIp} from '@/lib/rate-limit';
import clientPromise from '@/lib/mongodb';

interface SysPulseEntry {
  path: string;
  ts: number;
  userEmail?: string | null;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST']);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
  }

  // This endpoint intentionally stays usable without a session (it logs
  // client heartbeats). Abuse controls instead of full auth: rate limiting
  // and a hard cap on the stored path length.
  const rl = checkRateLimit(`sys-pulse:${getClientIp(req)}`, 30, 60_000);
  if (rl.limited) {
    return res.status(429).json({error: 'Too many requests. Please try again shortly.'});
  }

  const session = await getServerSession(req, res, authOptions);
  const userEmail = session?.user?.email ?? null;
  const {path} = req.body || {};
  if (typeof path !== 'string' || !path) {
    return res.status(400).json({error: 'path is required'});
  }
  if (path.length > 500) {
    return res.status(400).json({error: 'path is too long'});
  }

  const client = await clientPromise;
  const db = client.db('qt_portfolio');
  const entry: SysPulseEntry = {path, ts: Date.now(), userEmail};
  await db.collection('sys_pulse').insertOne(entry);

  return res.status(200).json({ok: true});
}
