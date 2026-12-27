import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';

import {authOptions} from '@/lib/auth';
import dbConnect from '@/lib/dbConnect';
import {cleanClientId} from '@/lib/remember';
import Contact from '@/models/Contact';

/** What a new contact may set (never its owner or id). */
const FIELDS = ['name', 'company', 'phone', 'email', 'notes', 'position', 'department', 'type', 'image', 'photo'] as const;

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user?.email) {
      return NextResponse.json({error: 'Unauthorized'}, {status: 401});
    }

    await dbConnect();
    const body = (await req.json()) ?? {};
    const userEmail = session.user.email;
    // The phone sends its own id: a retry after a lost reply gets the contact it already made
    const clientId = cleanClientId(body.clientId);
    if (clientId) {
      const existing = await Contact.findOne({userEmail, clientId});
      if (existing) return NextResponse.json({success: true, data: existing}, {status: 200});
    }
    const fields = Object.fromEntries(FIELDS.filter(k => body[k] !== undefined && body[k] !== null && body[k] !== '').map(k => [k, body[k]]));

    try {
      const newContact = await Contact.create({...fields, userEmail, clientId});
      return NextResponse.json({success: true, data: newContact}, {status: 201});
    } catch (e) {
      // Two copies of the same retry at once: the other one won
      const again = clientId ? await Contact.findOne({userEmail, clientId}) : null;
      if (again) return NextResponse.json({success: true, data: again}, {status: 200});
      throw e;
    }
  } catch (error) {
    console.error('Error in POST /api/contacts:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({success: false, error: errorMessage}, {status: 500});
  }
}

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !session.user?.email) {
      return NextResponse.json({error: 'Unauthorized'}, {status: 401});
    }

    await dbConnect();
    // ?lite=1: names and details without photos, for pickers that never show them
    const lite = new URL(req.url).searchParams.get('lite') === '1';
    const contacts = await Contact.find({userEmail: session.user.email})
      .select(lite ? '-photo' : '')
      .sort({name: 1})
      .lean();
    return NextResponse.json({success: true, data: contacts});
  } catch (error) {
    console.error('Error fetching Contacts:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({success: false, error: errorMessage}, {status: 500});
  }
}
