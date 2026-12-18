import {NextResponse} from 'next/server';

import dbConnect from '@/lib/dbConnect';
import {chartToClient, cleanPeople, loadPeopleIndex, saveLinkedDetails} from '@/lib/orgCharts';
import {requireUser} from '@/lib/requireUser';
import OrgChart from '@/models/OrgChart';

export const dynamic = 'force-dynamic';

// GET: your org charts (oldest first) and the people you can put on them
export async function GET() {
  const {session, error} = await requireUser('notesEnabled');
  if (error) return error;
  try {
    const userEmail = session.user.email!;
    await dbConnect();
    const [index, charts] = await Promise.all([loadPeopleIndex(userEmail), OrgChart.find({userEmail}).lean()]);
    charts.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    return NextResponse.json({success: true, data: {charts: charts.map(c => chartToClient(c, index)), staff: index.staff}});
  } catch (err) {
    console.error('Org charts: load failed:', err);
    return NextResponse.json({success: false, error: 'Could not load your org charts'}, {status: 500});
  }
}

// POST: a new chart
export async function POST(req: Request) {
  const {session, error} = await requireUser('notesEnabled');
  if (error) return error;
  try {
    const userEmail = session.user.email!;
    const body = (await req.json()) as {name?: unknown; people?: unknown};
    const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 120) : 'My team';
    await dbConnect();
    const index = await loadPeopleIndex(userEmail);
    const people = cleanPeople(body.people, index);
    const chart = await OrgChart.create({userEmail, name, people});
    await saveLinkedDetails(userEmail, people, index);
    return NextResponse.json({success: true, data: chartToClient(chart, await loadPeopleIndex(userEmail))}, {status: 201});
  } catch (err) {
    console.error('Org charts: create failed:', err);
    return NextResponse.json({success: false, error: 'Could not create the chart'}, {status: 500});
  }
}
