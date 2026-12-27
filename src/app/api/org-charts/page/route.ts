import mongoose from 'mongoose';
import {NextResponse} from 'next/server';

import dbConnect from '@/lib/dbConnect';
import {nextPlace} from '@/lib/notes/lists';
import {requireUser} from '@/lib/requireUser';
import NoteCategory from '@/models/NoteCategory';
import NoteSection from '@/models/NoteSection';
import Staff from '@/models/Staff';
import VendorProfile from '@/models/VendorProfile';

export const dynamic = 'force-dynamic';

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * POST: give someone on a chart a People-notebook page. Goes in the notebook you name, or else
 * your first People notebook. Their staff entry is linked to it (an existing unlinked entry with
 * the same name is reused, so "Assigned to" history carries over).
 */
export async function POST(req: Request) {
  const {session, error} = await requireUser('notesEnabled');
  if (error) return error;
  try {
    const userEmail = session.user.email!;
    const body = (await req.json()) as {name?: unknown; role?: unknown; categoryId?: unknown};
    const name = clean(body.name, 120);
    const role = clean(body.role, 120);
    if (!name) return NextResponse.json({success: false, error: 'Add a name first.'}, {status: 400});
    await dbConnect();

    const notebooks = await NoteCategory.find({userEmail, kind: 'people'}).select('name order').lean();
    notebooks.sort((a, b) => (Number((a as {order?: number}).order) || 0) - (Number((b as {order?: number}).order) || 0));
    const wanted = clean(body.categoryId, 40);
    const notebook = notebooks.find(n => String(n._id) === wanted) || notebooks[0];
    if (!notebook) {
      return NextResponse.json({success: false, error: 'Make a People notebook in Notes first, then try again.'}, {status: 400});
    }

    const order = await nextPlace(NoteSection, {userEmail, categoryId: notebook._id});
    const section = await NoteSection.create({userEmail, name, categoryId: notebook._id, order});
    await VendorProfile.findOneAndUpdate(
      {userEmail, sectionId: section._id},
      {$setOnInsert: {status: 'Active', 'person.title': role}},
      {upsert: true},
    );

    const same = (a: string) => a.trim().toLowerCase() === name.toLowerCase();
    const unlinked = (await Staff.find({userEmail, sectionId: null}).select('name').lean()).find(s => same(s.name));
    let staffId: mongoose.Types.ObjectId;
    if (unlinked) {
      await Staff.updateOne({_id: unlinked._id, userEmail}, {$set: {sectionId: section._id, name, ...(role ? {role} : {})}});
      staffId = unlinked._id as mongoose.Types.ObjectId;
    } else {
      const created = await Staff.create({userEmail, name, role, sectionId: section._id});
      staffId = created._id as mongoose.Types.ObjectId;
    }

    return NextResponse.json(
      {
        success: true,
        data: {_id: String(staffId), name, role, sectionId: String(section._id), categoryId: String(notebook._id), notebook: String(notebook.name)},
      },
      {status: 201},
    );
  } catch (err) {
    console.error('Org charts: create page failed:', err);
    return NextResponse.json({success: false, error: 'Could not create their People page'}, {status: 500});
  }
}
