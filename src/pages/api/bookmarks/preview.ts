/* eslint-disable simple-import-sort/imports */
import {getServerSession} from 'next-auth/next';
import type {NextApiRequest, NextApiResponse} from 'next';

import {authOptions} from '@/lib/auth';
import {readLinkPreview} from '@/lib/linkPreview';

/** GET /api/bookmarks/preview?url=… → {title, description, image, siteName, url} (see lib/linkPreview). */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session?.user?.email) return res.status(401).json({error: 'Unauthorized'});
  const raw = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!raw) return res.status(400).json({error: 'No link'});
  const preview = await readLinkPreview(raw);
  if (preview.title || preview.image) res.setHeader('Cache-Control', 'private, max-age=3600');
  return res.status(200).json(preview);
}
