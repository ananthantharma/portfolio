export const dynamic = 'force-dynamic';
import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';

import dbConnect from '@/lib/dbConnect';
import NoteCategory from '@/models/NoteCategory';
import NotePage from '@/models/NotePage';
import {authOptions} from '@/lib/auth';

export async function PUT(request: Request, {params}: {params: {id: string}}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  await dbConnect();
  try {
    const body = await request.json();
    // A notebook always stays with its owner
    delete body.userEmail;
    const category = await NoteCategory.findOneAndUpdate({_id: params.id, userEmail: session.user.email}, body, {
      new: true,
      runValidators: true,
    });
    if (!category) {
      return NextResponse.json({success: false, error: 'Category not found'}, {status: 404});
    }
    return NextResponse.json({success: true, data: category});
  } catch (error) {
    return NextResponse.json({success: false, error: error}, {status: 400});
  }
}

export async function DELETE(_request: Request, {params}: {params: {id: string}}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  await dbConnect();
  try {
    const category = await NoteCategory.findOneAndDelete({_id: params.id, userEmail: session.user.email});
    if (!category) {
      return NextResponse.json({success: false, error: 'Category not found'}, {status: 404});
    }
    // Cascade delete pages
    await NotePage.deleteMany({categoryId: params.id, userEmail: session.user.email});

    return NextResponse.json({success: true, data: {}});
  } catch (error) {
    return NextResponse.json({success: false, error: error}, {status: 400});
  }
}
