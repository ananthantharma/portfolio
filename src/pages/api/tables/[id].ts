import type {NextApiRequest, NextApiResponse} from 'next';
import {getServerSession} from 'next-auth/next';
import {authOptions} from '@/lib/auth';
import {checkRateLimit, getClientIp} from '@/lib/rate-limit';
import dbConnect from '@/lib/dbConnect';
import TableDoc from '@/models/TableDoc';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session?.user?.email) {
    return res.status(401).json({error: 'Unauthorized'});
  }
  const rl = checkRateLimit(`tables:${getClientIp(req)}`, 120, 60_000);
  if (rl.limited) {
    return res.status(429).json({error: 'Too many requests. Please try again shortly.'});
  }

  const {id} = req.query;
  if (typeof id !== 'string') {
    return res.status(400).json({error: 'id is required'});
  }

  await dbConnect();

  if (req.method === 'GET') {
    const table = await TableDoc.findById(id).lean();
    if (!table) return res.status(404).json({error: 'Table not found'});
    return res.status(200).json(table);
  }

  if (req.method === 'PUT') {
    const {name, columns, rows, description, tags} = req.body || {};
    const updated = await TableDoc.findByIdAndUpdate(
      id,
      {name, columns, rows, description, tags},
      {new: true, runValidators: true},
    ).lean();
    if (!updated) return res.status(404).json({error: 'Table not found'});
    return res.status(200).json(updated);
  }

  if (req.method === 'DELETE') {
    const deleted = await TableDoc.findByIdAndDelete(id).lean();
    if (!deleted) return res.status(404).json({error: 'Table not found'});
    return res.status(200).json({ok: true});
  }

  res.setHeader('Allow', ['GET', 'PUT', 'DELETE']);
  return res.status(405).end(`Method ${req.method} Not Allowed`);
}
