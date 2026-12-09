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

  await dbConnect();

  const {method} = req;

  switch (method) {
    case 'GET': {
      const tables = await TableDoc.find().sort({updatedAt: -1}).lean();
      return res.status(200).json(tables);
    }
    case 'POST': {
      const {name, columns, rows, description, tags} = req.body || {};
      if (!name || !Array.isArray(columns) || columns.length === 0) {
        return res.status(400).json({error: 'name and at least one column are required'});
      }
      if (!Array.isArray(rows)) {
        return res.status(400).json({error: 'rows must be an array'});
      }
      const created = await TableDoc.create({name, columns, rows, description, tags});
      return res.status(201).json(created);
    }
    default: {
      res.setHeader('Allow', ['GET', 'POST']);
      return res.status(405).end(`Method ${method} Not Allowed`);
    }
  }
}
