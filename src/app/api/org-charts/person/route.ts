import mongoose from 'mongoose';
import {NextResponse} from 'next/server';

import dbConnect from '@/lib/dbConnect';
import {requireUser} from '@/lib/requireUser';
import OrgChart from '@/models/OrgChart';
import Staff from '@/models/Staff';

export const dynamic = 'force-dynamic';

/** GET ?sectionId=: the org-chart details for the person on that People page, and which charts they're on. */
export async function GET(req: Request) {
  const {session, error} = await requireUser('notesEnabled');
  if (error) return error;
  const sectionId = new URL(req.url).searchParams.get('sectionId') || '';
  if (!mongoose.isValidObjectId(sectionId)) return NextResponse.json({success: false, error: 'Not found'}, {status: 404});
  try {
    const userEmail = session.user.email!;
    await dbConnect();
    const staff = await Staff.findOne({userEmail, sectionId}).select('org').lean();
    if (!staff) return NextResponse.json({success: true, data: null});
    const charts = await OrgChart.find({userEmail, 'people.staffId': staff._id}).select('name people').lean();
    const onCharts = charts.map(c => {
      const me = c.people.find(p => String(p.staffId) === String(staff._id));
      const manager = me?.managerId ? c.people.find(p => p.id === me.managerId)?.name || '' : '';
      const reports = me ? c.people.filter(p => p.managerId === me.id).length : 0;
      // Older charts hold the details until the person's entry has its own copy
      return {_id: String(c._id), name: c.name, manager, reports, fallback: me};
    });
    const org = staff.org?.updatedAt ? staff.org : onCharts[0]?.fallback || null;
    return NextResponse.json({
      success: true,
      data: {
        bundles: org?.bundles || [],
        lobs: org?.lobs || [],
        workload: org?.workload || [],
        comments: org?.comments || '',
        engagement: org?.engagement || '',
        charts: onCharts.map(({fallback: _f, ...c}) => c),
      },
    });
  } catch (err) {
    console.error('Org charts: person lookup failed:', err);
    return NextResponse.json({success: false, error: 'Could not load their org-chart details'}, {status: 500});
  }
}
