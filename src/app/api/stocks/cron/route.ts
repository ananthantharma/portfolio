import crypto from 'node:crypto';

import {NextResponse} from 'next/server';

import {requestSymbols} from '@/lib/stocks/datahub';
import {lastRefresh, refreshPrices, trackedSymbols} from '@/lib/stocks/store';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Scheduled price update. Called every 3 hours by the GitHub Actions workflow
 * (.github/workflows/stocks-refresh.yml) and once a day by Vercel Cron, both sending
 * "Authorization: Bearer <CRON_SECRET>". Runs closer than 20 minutes apart are skipped,
 * so the two schedules (and both GitHub repos) never double up.
 */
async function run(req: Request) {
  const secret = process.env.CRON_SECRET;
  const sent = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const ok = !!secret && sent.length === secret.length && crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(secret));
  if (!ok) return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  const last = await lastRefresh();
  if (last && Date.now() - Date.parse(last.at) < 20 * 60_000) return NextResponse.json({skipped: true, last});
  // Every symbol anyone follows should be in datahub (it ignores ones it already tracks)
  await requestSymbols(await trackedSymbols()).catch(() => undefined);
  const result = await refreshPrices('cron');
  return NextResponse.json({result}, {status: result.updated || !result.failed.length ? 200 : 502});
}

export const GET = run;
export const POST = run;
