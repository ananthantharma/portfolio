import {NextRequest, NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth';
import {checkRateLimit, getClientIp} from '@/lib/rate-limit';
import clientPromise from '@/lib/mongodb';
import {ObjectId} from 'mongodb';
import {put} from '@vercel/blob';

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user || !session.user.id) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  const {searchParams} = new URL(req.url);
  const todoId = searchParams.get('todoId');
  const client = await clientPromise;
  const db = client.db('qt_portfolio');

  const filter: any = {userId: new ObjectId(session.user.id)};
  if (todoId) filter.todoId = todoId;

  const attachments = await db
    .collection('attachments')
    .find(filter)
    .sort({createdAt: -1})
    .limit(100)
    .toArray();

  return NextResponse.json({attachments});
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user || !session.user.id) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  const rl = checkRateLimit(`attachments:${getClientIp(req)}`, 10, 60_000);
  if (rl.limited) {
    return NextResponse.json({error: 'Too many requests. Please try again shortly.'}, {status: 429});
  }
  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  const todoId = formData.get('todoId') as string | null;

  if (!file) {
    return NextResponse.json({error: 'No file provided'}, {status: 400});
  }
  if (!todoId) {
    return NextResponse.json({error: 'todoId is required'}, {status: 400});
  }

  const client = await clientPromise;
  const db = client.db('qt_portfolio');
  const userId = new ObjectId(session.user.id);
  const todoObjectId = new ObjectId(todoId);

  const todo = await db.collection('todos').findOne({_id: todoObjectId, userId});
  if (!todo) {
    return NextResponse.json({error: 'Todo not found'}, {status: 404});
  }

  const blob = await put(`todos/${todoId}/${Date.now()}-${file.name}`, file, {access: 'public'});

  const attachment = {
    userId,
    todoId: todoObjectId,
    name: file.name,
    size: file.size,
    type: file.type,
    url: blob.url,
    createdAt: new Date(),
  };

  const result = await db.collection('attachments').insertOne(attachment);

  return NextResponse.json({id: result.insertedId, ...attachment});
}
