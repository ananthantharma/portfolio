/* eslint-disable simple-import-sort/imports */
import {getServerSession} from 'next-auth/next';
import {ObjectId} from 'mongodb';
import type {NextApiRequest, NextApiResponse} from 'next';

import clientPromise from '../../../../lib/mongodb';
import {authOptions} from '@/lib/auth';

/** The small preview of a saved picture, as an image (kept out of the bookmark list to keep it light). */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const {id} = req.query;
  if (typeof id !== 'string' || !ObjectId.isValid(id)) return res.status(400).end();
  const session = await getServerSession(req, res, authOptions);
  if (!session?.user?.email) return res.status(401).end();
  if (!clientPromise) return res.status(503).end();

  const client = await clientPromise;
  const doc = await client
    .db(process.env.MONGODB_DB || 'qt_portfolio')
    .collection('bookmarks')
    .findOne({_id: new ObjectId(id), userEmail: session.user.email}, {projection: {thumb: 1}});
  const m = typeof doc?.thumb === 'string' ? doc.thumb.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/) : null;
  if (!m) return res.status(404).end();
  const buf = Buffer.from(m[2], 'base64');
  res.setHeader('Content-Type', m[1]);
  res.setHeader('Content-Length', String(buf.length));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // The preview never changes for a bookmark, so the browser can keep it
  res.setHeader('Cache-Control', 'private, max-age=604800, immutable');
  return res.status(200).send(buf);
}
