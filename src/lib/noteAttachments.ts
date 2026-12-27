import mongoose from 'mongoose';

import NotePage from '@/models/NotePage';

/** True when the page exists and belongs to this user (only then may its files be listed, added, opened or removed). */
export async function ownsPage(pageId: unknown, email: string): Promise<boolean> {
  if (typeof pageId !== 'string' && !(pageId instanceof mongoose.Types.ObjectId)) return false;
  const id = String(pageId);
  if (!mongoose.isValidObjectId(id)) return false;
  return !!(await NotePage.exists({_id: id, userEmail: email}));
}

/** Where Blob storage keeps its files: no other address is recorded as one of them. */
export function isBlobUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname.endsWith('.public.blob.vercel-storage.com');
  } catch {
    return false;
  }
}

/** Google's resumable-upload addresses are the only place file pieces may be forwarded to. */
export function isDriveUploadUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === 'www.googleapis.com' && u.pathname.startsWith('/upload/drive/');
  } catch {
    return false;
  }
}
