import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';

import {authOptions} from '@/lib/auth';
import dbConnect from '@/lib/dbConnect';
import Contact from '@/models/Contact';

export const dynamic = 'force-dynamic';

interface RouteParams {
  params: {
    id: string;
  };
}

// Fields the client may never set on update; `$`-prefixed keys are dropped too so a body like
// {"$set": {"userEmail": ...}} can't be used as a raw Mongo operator to bypass this.
const PROTECTED_FIELDS = new Set(['_id', 'userEmail', 'clientId', 'createdAt', 'updatedAt', '__v']);
/** Must always have a value; every other field is removed when sent empty (null or ""). */
const REQUIRED = new Set(['name', 'company']);

export async function PUT(req: Request, {params}: RouteParams) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user?.email) {
      return NextResponse.json({error: 'Unauthorized'}, {status: 401});
    }

    const body: unknown = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({success: false, error: 'Invalid request body'}, {status: 400});
    }

    const allowed = Object.entries(body).filter(([key]) => !PROTECTED_FIELDS.has(key) && !key.startsWith('$'));
    const empty = (v: unknown) => v === null || v === '';
    const update = Object.fromEntries(allowed.filter(([k, v]) => !empty(v) || REQUIRED.has(k)));
    const unset = Object.fromEntries(allowed.filter(([k, v]) => empty(v) && !REQUIRED.has(k)).map(([k]) => [k, '']));

    await dbConnect();
    const {id} = params;

    console.log('Updating Contact:', id);

    const updatedContact = await Contact.findOneAndUpdate(
      {_id: id, userEmail: session.user.email},
      {$set: update, ...(Object.keys(unset).length ? {$unset: unset} : {})},
      {new: true, runValidators: true},
    );

    if (!updatedContact) {
      return NextResponse.json({success: false, error: 'Contact not found'}, {status: 404});
    }

    return NextResponse.json({success: true, data: updatedContact});
  } catch (error) {
    console.error(`Error updating contact ${params.id}:`, error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({success: false, error: errorMessage}, {status: 500});
  }
}

export async function DELETE(_req: Request, {params}: RouteParams) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user?.email) {
      return NextResponse.json({error: 'Unauthorized'}, {status: 401});
    }

    await dbConnect();
    const {id} = params;

    console.log('Deleting Contact:', id);

    const deletedContact = await Contact.findOneAndDelete({_id: id, userEmail: session.user.email});

    if (!deletedContact) {
      return NextResponse.json({success: false, error: 'Contact not found'}, {status: 404});
    }

    return NextResponse.json({success: true, data: deletedContact});
  } catch (error) {
    console.error(`Error deleting contact ${params.id}:`, error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({success: false, error: errorMessage}, {status: 500});
  }
}
