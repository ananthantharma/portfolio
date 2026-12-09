/**
 * Tiny in-memory sliding-window rate limiter for API routes.
 * Per serverless instance — good enough to stop casual abuse floods.
 * Use Vercel Firewall / WAF rules for instance-wide enforcement.
 */
type Bucket = {count: number; resetAt: number};
const buckets = new Map<string, Bucket>();

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): {limited: boolean; retryAfterSec: number} {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    buckets.set(key, {count: 1, resetAt: now + windowMs});
    return {limited: false, retryAfterSec: 0};
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    return {limited: true, retryAfterSec: Math.ceil((bucket.resetAt - now) / 1000)};
  }
  return {limited: false, retryAfterSec: 0};
}

/**
 * Best-effort client IP. Vercel sets x-forwarded-for; fall back to the
 * socket address. Works for both App Router (Headers instance) and
 * Pages API routes (plain headers object).
 */
export function getClientIp(req: any): string {
  const headers = req?.headers;
  const forwarded =
    headers?.['x-forwarded-for'] ??
    (typeof headers?.get === 'function' ? headers.get('x-forwarded-for') : undefined);
  if (typeof forwarded === 'string' && forwarded) return forwarded.split(',')[0].trim();
  if (Array.isArray(forwarded) && forwarded.length) return String(forwarded[0]).trim();
  return req?.socket?.remoteAddress || req?.ip || 'unknown';
}
