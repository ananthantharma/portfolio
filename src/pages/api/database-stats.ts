import mongoose from 'mongoose';
import {NextApiRequest, NextApiResponse} from 'next';

import dbConnect from '@/lib/dbConnect';
import {requireApiUser} from '@/lib/requireUser';

// The storage meter changes slowly: ask the database at most every 10 minutes per server
const TEN_MINUTES = 10 * 60 * 1000;
let cached: {at: number; data: Record<string, number>} | null = null;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await requireApiUser(req, res);
  if (!session) return;

  if (req.method !== 'GET') {
    return res.status(405).json({success: false, message: 'Method not allowed'});
  }

  res.setHeader('Cache-Control', 'private, max-age=600');
  if (cached && Date.now() - cached.at < TEN_MINUTES) return res.status(200).json({success: true, data: cached.data});

  try {
    await dbConnect();

    const db = mongoose.connection.db;
    if (!db) {
      throw new Error('Database connection failed');
    }

    const stats = await db.stats();

    // stats.storageSize: The size of the data in the database
    // stats.indexSize: The size of the indexes
    const totalSize = (stats.storageSize || 0) + (stats.indexSize || 0);

    const data = {
      totalSizeBytes: totalSize,
      storageSize: stats.storageSize,
      indexSize: stats.indexSize,
      objectCount: stats.objects,
    };
    cached = {at: Date.now(), data};
    return res.status(200).json({success: true, data});
  } catch (error) {
    console.error('Error fetching database stats:', error);
    return res.status(500).json({success: false, message: 'Internal Server Error'});
  }
}
