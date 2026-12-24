/* eslint-disable simple-import-sort/imports */
import {getServerSession} from 'next-auth/next';
import type {NextApiRequest, NextApiResponse} from 'next';

import clientPromise from '../../lib/mongodb';
import {authOptions} from '@/lib/auth';
import {ObjectId} from 'mongodb';
import {cleanClientId} from '@/lib/remember';
import {cleanAttachments, cleanCover, cleanSectionId, cleanTags, cleanText, cleanThumb, faviconFor} from '@/lib/bookmarkFields';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const session = await getServerSession(req, res, authOptions);
    if (!session || !session.user?.email) {
      return res.status(401).json({error: 'Unauthorized'});
    }

    if (!clientPromise) {
      return res.status(503).json({error: 'Database not configured. Please set MONGODB_URI environment variable.'});
    }

    const client = await clientPromise;
    const db = client.db(process.env.MONGODB_DB || 'qt_portfolio');
    const collection = db.collection('bookmarks');
    const userEmail = session.user.email;

    if (req.method === 'GET') {
      // ?sectionId= → just what's saved to one project / vendor / person page.
      // Picture previews are left out of the list (they load from /api/bookmarks/thumb/<id>).
      const sectionId = cleanSectionId(req.query.sectionId);
      const filter = sectionId ? {userEmail, sectionId} : {userEmail};
      const bookmarks = await collection.find(filter, {projection: {thumb: 0}}).sort({category: 1, title: 1}).toArray();
      res.status(200).json({bookmarks});
    } else if (req.method === 'POST') {
      const {title, url, category, description, tags, notes, favorite} = req.body;

      if (!title || typeof url !== 'string' || !category) {
        return res.status(400).json({error: 'Missing required fields'});
      }
      // The phone sends its own id: a retry after a lost reply gets the bookmark it already made
      const clientId = cleanClientId(req.body.clientId);
      if (clientId) {
        const existing = await collection.findOne({userEmail, clientId}, {projection: {_id: 1, icon: 1, hasThumb: 1}});
        if (existing) return res.status(200).json({success: true, id: existing._id, icon: existing.icon ?? '', hasThumb: !!existing.hasThumb});
      }

      // A bookmark can also be a document kept in Google Drive (downloaded from the bookmarks list)
      const {kind, driveFileId, fileName, mimeType, size} = req.body;
      const isFile = kind === 'file' && typeof driveFileId === 'string' && /^[A-Za-z0-9_-]+$/.test(driveFileId);
      // A picture pasted or dropped in: the file is in Drive (attachments), with a small preview kept here
      const isImage = kind === 'image';
      const thumb = cleanThumb(req.body.thumb);

      const newBookmark = {
        userEmail,
        title: String(title).slice(0, 300),
        url,
        category: String(category).slice(0, 80),
        description: typeof description === 'string' ? description : '',
        notes: typeof notes === 'string' ? notes.slice(0, 20000) : '',
        tags: cleanTags(tags),
        path: [category],
        favorite: favorite === true,
        attachments: cleanAttachments(req.body.attachments),
        openCount: 0,
        added_timestamp: Math.floor(Date.now() / 1000).toString(),
        icon: isFile || isImage ? '' : faviconFor(url),
        // Link previews (from the page's own tags) and where it's saved
        cover: cleanCover(req.body.cover),
        siteName: cleanText(req.body.siteName, 120),
        sectionId: cleanSectionId(req.body.sectionId),
        ...(clientId ? {clientId} : {}),
        ...(isImage ? {kind: 'image', width: Number(req.body.width) || 0, height: Number(req.body.height) || 0} : {}),
        ...(thumb ? {thumb, hasThumb: true} : {}),
        ...(isFile
          ? {
              kind: 'file',
              driveFileId,
              fileName: typeof fileName === 'string' ? fileName.slice(0, 500) : title,
              mimeType: typeof mimeType === 'string' ? mimeType.slice(0, 200) : '',
              size: Number.isFinite(Number(size)) ? Number(size) : 0,
            }
          : {}),
      };

      const result = await collection.insertOne(newBookmark);
      res.status(201).json({success: true, id: result.insertedId, icon: newBookmark.icon, hasThumb: !!thumb});
    } else if (req.method === 'PATCH' && (req.body?.action === 'bulkUpdate' || req.body?.action === 'bulkDelete')) {
      // Several at once: move to a collection, save to a page, star, tag, or delete
      const ids = (Array.isArray(req.body.ids) ? req.body.ids : []).filter((id: unknown) => typeof id === 'string' && ObjectId.isValid(id)).slice(0, 500);
      if (!ids.length) return res.status(400).json({error: 'Nothing selected'});
      const filter = {userEmail, _id: {$in: ids.map((id: string) => new ObjectId(id))}};
      if (req.body.action === 'bulkDelete') {
        const result = await collection.deleteMany(filter);
        return res.status(200).json({success: true, deleted: result.deletedCount});
      }
      const p = req.body.set || {};
      const set: Record<string, unknown> = {updated_timestamp: Math.floor(Date.now() / 1000).toString()};
      if (typeof p.category === 'string' && p.category.trim()) {
        set.category = p.category.trim().slice(0, 80);
        set.path = [set.category];
      }
      if (p.sectionId !== undefined) set.sectionId = cleanSectionId(p.sectionId);
      if (typeof p.favorite === 'boolean') set.favorite = p.favorite;
      const update: Record<string, unknown> = {$set: set};
      const addTags = cleanTags(p.addTags);
      if (addTags.length) update.$addToSet = {tags: {$each: addTags}};
      const result = await collection.updateMany(filter, update);
      return res.status(200).json({success: true, modified: result.modifiedCount});
    } else if (req.method === 'PATCH') {
      // Rename a category on every bookmark in it (renaming onto an existing one merges them)
      const {action, from, to} = req.body || {};
      if (action !== 'renameCategory' || typeof from !== 'string' || typeof to !== 'string' || !to.trim()) {
        return res.status(400).json({error: 'Give the category a name'});
      }
      const name = to.trim().slice(0, 80);
      const result = await collection.updateMany({userEmail, category: from}, {$set: {category: name, path: [name]}});
      res.status(200).json({success: true, modified: result.modifiedCount});
    } else {
      res.status(405).json({error: 'Method not allowed'});
    }
  } catch (e: unknown) {
    console.error('API Error:', e);
    const errorMessage = e instanceof Error ? e.message : 'Unknown error';
    res.status(500).json({error: `Failed to process request: ${errorMessage}`});
  }
}
