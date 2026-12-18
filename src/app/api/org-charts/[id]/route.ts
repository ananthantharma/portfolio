import mongoose from 'mongoose';
import {NextResponse} from 'next/server';

import dbConnect from '@/lib/dbConnect';
import {chartToClient, cleanPeople, loadPeopleIndex, saveLinkedDetails} from '@/lib/orgCharts';
import {requireUser} from '@/lib/requireUser';
import OrgChart from '@/models/OrgChart';

export const dynamic = 'force-dynamic';

// PUT: save a chart (name and/or the whole list of people)
export async function PUT(req: Request, {params}: {params: {id: string}}) {
  const {session, error} = await requireUser('notesEnabled');
  if (error) return error;
  if (!mongoose.isValidObjectId(params.id)) return NextResponse.json({success: false, error: 'Not found'}, {status: 404});
  try {
    const userEmail = session.user.email!;
    const body = (await req.json()) as {name?: unknown; people?: unknown};
    await dbConnect();
    const chart = await OrgChart.findOne({_id: params.id, userEmail});
    if (!chart) return NextResponse.json({success: false, error: 'Not found'}, {status: 404});
    const index = await loadPeopleIndex(userEmail);
    if (typeof body.name === 'string' && body.name.trim()) chart.name = body.name.trim().slice(0, 120);
    if (Array.isArray(body.people)) {
      const people = cleanPeople(body.people, index);
      chart.people = people;
      await saveLinkedDetails(userEmail, people, index);
    }
    await chart.save();
    return NextResponse.json({success: true, data: chartToClient(chart, await loadPeopleIndex(userEmail))});
  } catch (err) {
    console.error('Org charts: save failed:', err);
    return NextResponse.json({success: false, error: 'Could not save the chart'}, {status: 500});
  }
}

// DELETE: remove a chart (people's pages and their details stay)
export async function DELETE(_req: Request, {params}: {params: {id: string}}) {
  const {session, error} = await requireUser('notesEnabled');
  if (error) return error;
  if (!mongoose.isValidObjectId(params.id)) return NextResponse.json({success: false, error: 'Not found'}, {status: 404});
  try {
    await dbConnect();
    const res = await OrgChart.deleteOne({_id: params.id, userEmail: session.user.email});
    if (!res.deletedCount) return NextResponse.json({success: false, error: 'Not found'}, {status: 404});
    return NextResponse.json({success: true});
  } catch (err) {
    console.error('Org charts: delete failed:', err);
    return NextResponse.json({success: false, error: 'Could not delete the chart'}, {status: 500});
  }
}
