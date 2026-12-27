import {NextApiRequest, NextApiResponse} from 'next';
import {getServerSession} from 'next-auth';

import dbConnect from '@/lib/dbConnect';
import AccessLog from '@/models/AccessLog';

import {authOptions} from '@/lib/auth';
import {checkRateLimit, getClientIp} from '@/lib/rate-limit';

// Visits are kept for 30 days. Older ones are cleared here, at most every 6 hours per server,
// so the log never grows past a month without needing a scheduled job.
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const CLEAN_EVERY_MS = 6 * 60 * 60 * 1000;
let lastCleanup = 0;
async function clearOldVisits() {
  if (Date.now() - lastCleanup < CLEAN_EVERY_MS) return;
  lastCleanup = Date.now();
  try {
    await AccessLog.deleteMany({timestamp: {$lt: new Date(Date.now() - KEEP_MS)}});
  } catch (error) {
    lastCleanup = 0; // try again on the next visit
    console.error('Could not clear old visits:', error);
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({error: 'Method Not Allowed'});
  }

  // Public visit logger: cap how often one visitor can write a log entry
  if (checkRateLimit(`sys-pulse:${getClientIp(req)}`, 30, 60_000).limited) {
    return res.status(429).json({error: 'Too many requests'});
  }

  await dbConnect();
  const session = await getServerSession(req, res, authOptions);

  try {
    const {path} = req.body;

    // Extract IP robustly
    const forwardedFor = req.headers['x-forwarded-for'];
    let ip = 'unknown';
    if (typeof forwardedFor === 'string') {
      ip = forwardedFor.split(',')[0].trim();
    } else if (Array.isArray(forwardedFor) && forwardedFor.length > 0) {
      ip = forwardedFor[0].trim();
    } else if (req.socket.remoteAddress) {
      ip = req.socket.remoteAddress;
    }

    const userAgent = req.headers['user-agent'] || 'unknown';

    await AccessLog.create({
      ip,
      path: typeof path === 'string' && path ? path.slice(0, 500) : 'unknown',
      timestamp: new Date(),
      userEmail: session?.user?.email || undefined,
      userAgent: String(userAgent).slice(0, 500),
    });
    await clearOldVisits();

    return res.status(200).json({success: true});
  } catch (error) {
    console.error('Log Visit Error:', error);
    return res.status(500).json({error: 'Failed to log visit'});
  }
}
