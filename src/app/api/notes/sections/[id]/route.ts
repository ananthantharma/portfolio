export const dynamic = 'force-dynamic';
import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';

import dbConnect from '@/lib/dbConnect';
import NotePage from '@/models/NotePage';
import NoteSection from '@/models/NoteSection';
import VendorFile from '@/models/VendorFile';
import VendorProfile from '@/models/VendorProfile';
import {authOptions} from '@/lib/auth';

export async function PUT(request: Request, {params}: {params: {id: string}}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  await dbConnect();
  try {
    const body = await request.json();
    // A section always stays with its owner
    delete body.userEmail;
    const section = await NoteSection.findOneAndUpdate({_id: params.id, userEmail: session.user.email}, body, {
      new: true,
      runValidators: true,
    });
    if (!section) {
      return NextResponse.json({success: false, error: 'Section not found'}, {status: 404});
    }
    return NextResponse.json({success: true, data: section});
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
    const deletedSection = await NoteSection.findOneAndDelete({_id: params.id, userEmail: session.user.email});
    if (!deletedSection) {
      return NextResponse.json({success: false, error: 'Section not found'}, {status: 404});
    }
    // Delete associated pages
    await NotePage.deleteMany({sectionId: params.id, userEmail: session.user.email});

    // Vendor sections also own a profile and its uploaded files
    const vendor = await VendorProfile.findOneAndDelete({sectionId: params.id, userEmail: session.user.email});
    if (vendor) {
      const fileIds = [
        vendor.orgChart?.imageFileId,
        vendor.orgChart?.flowPngFileId,
        ...vendor.documents.map(doc => doc.fileId),
      ].filter(Boolean);
      if (fileIds.length) await VendorFile.deleteMany({_id: {$in: fileIds}, userEmail: vendor.userEmail});
    }

    return NextResponse.json({success: true, data: {}});
  } catch (error) {
    return NextResponse.json({success: false, error: error}, {status: 400});
  }
}
