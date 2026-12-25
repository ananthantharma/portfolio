import {isValidObjectId, Types} from 'mongoose';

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

/** Flags that stand in for the pictures, which lists and details never carry. */
export const PICTURE_FLAGS = {
  hasThumb: {$cond: [{$gt: [{$strLenBytes: {$ifNull: ['$thumb', '']}}, 0]}, true, false]},
  hasPicture: {$cond: [{$or: [{$gt: ['$drive.id', null]}, {$gt: [{$strLenBytes: {$ifNull: ['$imageUrl', '']}}, 0]}]}, true, false]},
};

/** One invoice the person may see, without its pictures; null when it isn't theirs or doesn't exist. */
export async function findInvoice(id: string, scope: object) {
  if (!isValidObjectId(id)) return null;
  const [doc] = await Invoice.aggregate([
    {$match: {_id: new Types.ObjectId(id), ...scope}},
    {$addFields: PICTURE_FLAGS},
    {$project: LIST_PROJECTION},
  ]);
  return doc ?? null;
}
