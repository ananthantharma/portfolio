import type {NextApiRequest, NextApiResponse} from 'next';
import {requireApiUser} from '@/lib/requireUser';

import clientPromise from '../../../lib/mongodb';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await requireApiUser(req, res);
  if (!session) return;

  if (req.method !== 'PUT') {
    return res.status(405).json({error: 'Method not allowed'});
  }

  try {
    const {oldCategory, newCategory} = req.body;

    if (!oldCategory || !newCategory) {
      return res.status(400).json({error: 'Missing required fields'});
    }

    if (!clientPromise) {
      return res.status(503).json({error: 'Database not configured. Please set MONGODB_URI environment variable.'});
    }

    const client = await clientPromise;
    const db = client.db(process.env.MONGODB_DB || 'qt_portfolio');

    const result = await db
      .collection('bookmarks')
      .updateMany({userEmail: session.user.email, category: oldCategory}, {$set: {category: newCategory}});

    res.status(200).json({
      success: true,
      modifiedCount: result.modifiedCount,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({error: 'Failed to update category'});
  }
}
