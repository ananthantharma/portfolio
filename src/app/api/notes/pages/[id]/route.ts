import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';

import {authOptions} from '@/lib/auth';
import dbConnect from '@/lib/dbConnect';
import {saveSearchText} from '@/lib/notes/searchText';
import NotePage from '@/models/NotePage';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, {params}: {params: {id: string}}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  await dbConnect();
  try {
    const page = await NotePage.findOne({_id: params.id, userEmail: session.user.email}).populate('sectionId');
    if (!page) {
      return NextResponse.json({success: false, error: 'Page not found'}, {status: 404});
    }
    return NextResponse.json({success: true, data: page});
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json({success: false, error: errorMessage}, {status: 400});
  }
}

export async function PUT(request: Request, {params}: {params: {id: string}}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  await dbConnect();
  try {
    const body = await request.json();
    // A page always stays with its owner
    delete body.userEmail;
    // Normalize move semantics: a page belongs to EITHER a section OR a category root
    if (body.sectionId) {
      body.categoryId = null;
    } else if (body.categoryId) {
      body.sectionId = null;
    }
    const page = await NotePage.findOneAndUpdate({_id: params.id, userEmail: session.user.email}, body, {
      new: true,
      runValidators: true,
    });
    if (!page) {
      return NextResponse.json({success: false, error: 'Page not found'}, {status: 404});
    }
    if (body.tabs !== undefined || body.content !== undefined) await saveSearchText(page);
    return NextResponse.json({success: true, data: page});
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json({success: false, error: errorMessage}, {status: 400});
  }
}

export async function DELETE(_request: Request, {params}: {params: {id: string}}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  await dbConnect();
  try {
    const page = await NotePage.findOneAndDelete({_id: params.id, userEmail: session.user.email});
    if (!page) {
      return NextResponse.json({success: false, error: 'Page not found'}, {status: 404});
    }
    return NextResponse.json({success: true, data: {}});
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json({success: false, error: errorMessage}, {status: 400});
  }
}
