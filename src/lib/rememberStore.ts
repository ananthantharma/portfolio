import mongoose from 'mongoose';

import dbConnect from './dbConnect';
import {cleanFileName, REMEMBER_MAX_FILE} from './remember';

let bucket: InstanceType<typeof mongoose.mongo.GridFSBucket> | undefined;

/**
 * The GridFS "attachments" bucket, made with mongoose's own MongoDB driver: a bucket from the
 * separately installed driver (another version) hangs on the connection mongoose opened.
 */
export async function rememberBucket() {
  if (bucket) return bucket;
  await dbConnect();
  if (!mongoose.connection.db) throw new Error('Database connection not established');
  bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, {bucketName: 'attachments'});
  return bucket;
}

export class FileTooBig extends Error {}

/** Files from a form, checked for size before anything is stored. */
export function formFiles(form: FormData): File[] {
  const files = form.getAll('file').filter((f): f is File => typeof f === 'object' && f !== null && 'arrayBuffer' in f);
  if (files.some(f => f.size > REMEMBER_MAX_FILE)) throw new FileTooBig();
  return files;
}

/** Stores the file's bytes in GridFS, tagged with its owner and item. */
export async function storeFile(file: File, email: string, itemId: mongoose.Types.ObjectId) {
  const bucket = await rememberBucket();
  const name = cleanFileName(file.name);
  const mime = (file.type || 'application/octet-stream').slice(0, 120);
  const buffer = Buffer.from(await file.arrayBuffer());
  const gridId: mongoose.Types.ObjectId = await new Promise((resolve, reject) => {
    const up = bucket.openUploadStream(name, {contentType: mime, metadata: {owner: email, remember: itemId}} as never);
    up.on('finish', () => resolve(up.id as unknown as mongoose.Types.ObjectId));
    up.on('error', reject);
    up.end(buffer);
  });
  return {gridId, name, mime, size: buffer.length};
}

export async function removeStored(gridIds: Array<mongoose.Types.ObjectId | string>) {
  const bucket = await rememberBucket();
  for (const id of gridIds) {
    try {
      await bucket.delete(new mongoose.Types.ObjectId(String(id)));
    } catch {
      // already gone
    }
  }
}
