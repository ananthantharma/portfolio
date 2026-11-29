import mongoose from 'mongoose';
import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';

import {authOptions} from '@/lib/auth';
import dbConnect from '@/lib/dbConnect';
import NoteSection from '@/models/NoteSection';
import Staff from '@/models/Staff';
import ToDo from '@/models/ToDo';
import VendorProfile from '@/models/VendorProfile';

export const dynamic = 'force-dynamic';

const clean = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : undefined);
const shape = (p: {_id: unknown; name: string; email?: string; role?: string; sectionId?: unknown; hidden?: boolean}) => ({
  _id: String(p._id),
  name: p.name,
  email: p.email || '',
  role: p.role || '',
  sectionId: p.sectionId ? String(p.sectionId) : null,
  hidden: !!p.hidden,
});

/**
 * PATCH: edit someone's name, email or role, or hide / show them in "Assigned to".
 * Someone with a person page keeps it in step (the page is renamed, its email and role updated),
 * and tasks already assigned to them show the new name and email.
 */
export async function PATCH(req: Request, {params}: {params: {id: string}}) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) return NextResponse.json({success: false, error: 'Unauthorized'}, {status: 401});
    if (!mongoose.isValidObjectId(params.id)) return NextResponse.json({success: false, error: 'Not found'}, {status: 404});
    const userEmail = session.user.email;
    const body = (await req.json()) as {name?: unknown; email?: unknown; role?: unknown; hidden?: unknown};
    const name = clean(body.name, 120);
    const email = clean(body.email, 200);
    const role = clean(body.role, 120);
    if (name !== undefined && !name) return NextResponse.json({success: false, error: 'Add a name.'}, {status: 400});
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({success: false, error: 'That email address does not look right.'}, {status: 400});
    }
    await dbConnect();
    const person = await Staff.findOne({_id: params.id, userEmail});
    if (!person) return NextResponse.json({success: false, error: 'Not found'}, {status: 404});

    const renamed = name !== undefined && name !== person.name;
    const emailChanged = email !== undefined && email !== (person.email || '');
    const roleChanged = role !== undefined && role !== (person.role || '');
    if (name !== undefined) person.name = name;
    if (email !== undefined) person.email = email;
    if (role !== undefined) person.role = role;
    if (typeof body.hidden === 'boolean') person.hidden = body.hidden;
    await person.save();

    const writes: Promise<unknown>[] = [];
    if (person.sectionId) {
      if (renamed) writes.push(NoteSection.updateOne({_id: person.sectionId, userEmail}, {$set: {name: person.name}}));
      const profile: Record<string, string> = {};
      if (emailChanged) profile['person.email'] = person.email || '';
      if (roleChanged) profile['person.title'] = person.role || '';
      if (Object.keys(profile).length) writes.push(VendorProfile.updateOne({userEmail, sectionId: person.sectionId}, {$set: profile}));
    }
    if (renamed || emailChanged) {
      writes.push(ToDo.updateMany({userEmail, 'assignedTo.staffId': person._id}, {$set: {'assignedTo.name': person.name, 'assignedTo.email': person.email || ''}}));
    }
    await Promise.all(writes);
    return NextResponse.json({success: true, data: shape(person)});
  } catch (error) {
    console.error('Error updating staff:', error);
    return NextResponse.json({success: false, error: 'Could not save that change'}, {status: 500});
  }
}

// DELETE: remove someone from the list (tasks already assigned to them keep their name).
// Someone with a person page is hidden instead: their page would otherwise add them straight back.
export async function DELETE(_req: Request, {params}: {params: {id: string}}) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) return NextResponse.json({success: false, error: 'Unauthorized'}, {status: 401});
    if (!mongoose.isValidObjectId(params.id)) return NextResponse.json({success: false, error: 'Not found'}, {status: 404});
    await dbConnect();
    const person = await Staff.findOne({_id: params.id, userEmail: session.user.email});
    if (!person) return NextResponse.json({success: false, error: 'Not found'}, {status: 404});
    if (person.sectionId) {
      person.hidden = true;
      await person.save();
      return NextResponse.json({success: true, data: shape(person)});
    }
    await Staff.deleteOne({_id: person._id, userEmail: session.user.email});
    return NextResponse.json({success: true, data: null});
  } catch (error) {
    console.error('Error deleting staff:', error);
    return NextResponse.json({success: false, error: 'Could not remove that person'}, {status: 500});
  }
}
