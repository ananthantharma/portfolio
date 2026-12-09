import {NextRequest, NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth';
import {checkRateLimit, getClientIp} from '@/lib/rate-limit';
import clientPromise from '@/lib/mongodb';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  const client = await clientPromise;
  const db = client.db('qt_portfolio');
  const templates = await db.collection('pdf_templates').find({}).sort({updatedAt: -1}).limit(50).toArray();
  return NextResponse.json({templates});
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  const rl = checkRateLimit(`pdf-autofill-templates:${getClientIp(req)}`, 30, 60_000);
  if (rl.limited) {
    return NextResponse.json({error: 'Too many requests. Please try again shortly.'}, {status: 429});
  }
  try {
    const body = await req.json();
    const {name, fields, mapping, sampleFileName} = body;
    if (!name || !Array.isArray(fields) || !mapping) {
      return NextResponse.json({error: 'name, fields and mapping are required'}, {status: 400});
    }
    const client = await clientPromise;
    const db = client.db('qt_portfolio');
    const result = await db.collection('pdf_templates').insertOne({
      name,
      fields,
      mapping,
      sampleFileName: sampleFileName || null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    return NextResponse.json({id: result.insertedId, name});
  } catch (err) {
    console.error(err);
    return NextResponse.json({error: 'Failed to save template'}, {status: 500});
  }
}
