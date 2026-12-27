import {isValidObjectId} from 'mongoose';

import dbConnect from '@/lib/dbConnect';
import {invoiceOwners, LIST_PROJECTION} from '@/lib/invoices';
import {requireUser} from '@/lib/requireUser';
import Invoice from '@/models/Invoice';

/** Signed in with invoice access; then the invoices this person may see. */
export async function invoiceAccess() {
  const guard = await requireUser('invoiceEnabled');
  if (guard.error) return {error: guard.error};
  await dbConnect();
  const email = guard.session.user!.email!;
  return {email, scope: {userEmail: {$in: invoiceOwners(email)}}};
}

/**
 * Says of each invoice whether it has a preview and a picture, which lists and details never carry.
 * Asked with plain searches: the live database (Oracle's MongoDB API) refuses operators like $strLenBytes.
 */
export async function withPictureFlags<T extends {_id: unknown; drive?: {id?: string} | null}>(docs: T[]) {
  const ids = docs.map(d => d._id);
  const having = async (field: 'imageUrl' | 'thumb') => {
    try {
      const found = await Invoice.find({_id: {$in: ids}, [field]: {$exists: true, $ne: null}}, {_id: 1}).lean();
      return new Set(found.map(d => String(d._id)));
    } catch (e) {
      // The invoices matter more than their previews
      console.error(`Could not tell which invoices have a picture (${field}):`, e);
      return new Set<string>();
    }
  };
  const [pictures, thumbs] = await Promise.all([having('imageUrl'), having('thumb')]);
  return docs.map(d => ({...d, hasThumb: thumbs.has(String(d._id)), hasPicture: !!d.drive?.id || pictures.has(String(d._id))}));
}

/** One invoice the person may see, without its pictures; null when it isn't theirs or doesn't exist. */
export async function findInvoice(id: string, scope: object) {
  if (!isValidObjectId(id)) return null;
  const doc = await Invoice.findOne({_id: id, ...scope}, LIST_PROJECTION).lean();
  return doc ? (await withPictureFlags([doc]))[0] : null;
}
