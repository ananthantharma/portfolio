import {NextRequest, NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth';
import {getGoogleTokensForUser} from '@/lib/googleTokens';

async function getToken(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return null;
  const tokens = await getGoogleTokensForUser(session.user.id);
  return tokens?.accessToken ?? null;
}

export async function GET(req: NextRequest) {
  const accessToken = await getToken();
  if (!accessToken) {
    return NextResponse.json({error: 'No access token. Please re-sign in.'}, {status: 401});
  }
  const {searchParams} = new URL(req.url);
  const timeMin = searchParams.get('timeMin') || new Date().toISOString();
  const timeMax = searchParams.get('timeMax') || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}&singleEvents=true&orderBy=startTime&maxResults=250`,
    {headers: {Authorization: `Bearer ${accessToken}`}},
  );
  if (!res.ok) {
    return NextResponse.json({error: 'Failed to fetch calendar events'}, {status: res.status});
  }
  const data = await res.json();
  return NextResponse.json(data.items || []);
}

export async function POST(req: NextRequest) {
  const accessToken = await getToken();
  if (!accessToken) {
    return NextResponse.json({error: 'No access token. Please re-sign in.'}, {status: 401});
  }
  const body = await req.json();
  const {summary, description, start, end, location} = body;
  if (!summary || !start || !end) {
    return NextResponse.json({error: 'summary, start and end are required'}, {status: 400});
  }
  const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST',
    headers: {Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({
      summary,
      description,
      location,
      start: {dateTime: start},
      end: {dateTime: end},
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    return NextResponse.json({error: 'Failed to create event', detail: text.slice(0, 300)}, {status: res.status});
  }
  const data = await res.json();
  return NextResponse.json(data);
}
