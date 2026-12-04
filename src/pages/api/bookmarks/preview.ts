/* eslint-disable simple-import-sort/imports */
import {lookup} from 'node:dns/promises';
import {isIP} from 'node:net';
import {getServerSession} from 'next-auth/next';
import type {NextApiRequest, NextApiResponse} from 'next';

import {authOptions} from '@/lib/auth';

/**
 * GET /api/bookmarks/preview?url=… → {title, description, image, siteName, url}
 * Reads a web page's own preview tags (Open Graph / Twitter / <title>) so a saved link gets a picture and summary.
 * Only public web addresses are fetched (never this server's own network), with a short timeout and size cap.
 */

const MAX_BYTES = 600_000;
const TIMEOUT_MS = 7000;

function privateAddress(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80')) return true;
    const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return mapped ? privateAddress(mapped[1]) : false;
  }
  const [a, b] = ip.split('.').map(Number);
  return (
    a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
  );
}

async function safeUrl(raw: string): Promise<URL | null> {
  let u: URL;
  try {
    u = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
  if (u.port && !['80', '443'].includes(u.port)) return null;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(host)) return null;
  try {
    const addrs = isIP(host) ? [{address: host}] : await lookup(host, {all: true});
    if (!addrs.length || addrs.some(a => privateAddress(a.address))) return null;
  } catch {
    return null;
  }
  return u;
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();

function metaOf(html: string, keys: string[]) {
  for (const key of keys) {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*>`, 'i');
    const tag = html.match(re)?.[0];
    const content = tag?.match(/content=["']([^"']*)["']/i)?.[1];
    if (content) return decode(content);
  }
  return '';
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);
  if (!session?.user?.email) return res.status(401).json({error: 'Unauthorized'});
  const raw = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!raw) return res.status(400).json({error: 'No link'});

  let url = await safeUrl(raw);
  if (!url) return res.status(200).json({url: raw});

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    // Follow up to 4 redirects by hand, checking each address
    let page: Response | null = null;
    for (let hop = 0; hop < 5; hop++) {
      page = await fetch(url.toString(), {
        redirect: 'manual',
        signal: ctrl.signal,
        headers: {'User-Agent': 'Mozilla/5.0 (compatible; LinkPreview/1.0)', Accept: 'text/html,application/xhtml+xml'},
      });
      const next = page.status >= 300 && page.status < 400 ? page.headers.get('location') : null;
      if (!next) break;
      const resolved = await safeUrl(new URL(next, url).toString());
      if (!resolved) return res.status(200).json({url: url.toString()});
      url = resolved;
    }
    if (!page || !page.ok || !/html/i.test(page.headers.get('content-type') || '') || !page.body) return res.status(200).json({url: url.toString()});

    // Only the start of the page is needed (the <head>)
    const reader = page.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const {done, value} = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      size += value.length;
      if (size > MAX_BYTES || Buffer.concat(chunks).toString('latin1').includes('</head>')) break;
    }
    void reader.cancel().catch(() => undefined);
    const html = Buffer.concat(chunks).toString('utf8');

    const title = metaOf(html, ['og:title', 'twitter:title']) || decode(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] || '');
    const description = metaOf(html, ['og:description', 'twitter:description', 'description']);
    let image = metaOf(html, ['og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src']);
    if (image) {
      try {
        image = new URL(image, url).toString();
        if (!/^https?:/.test(image)) image = '';
      } catch {
        image = '';
      }
    }
    res.setHeader('Cache-Control', 'private, max-age=3600');
    return res.status(200).json({
      url: url.toString(),
      title: title.slice(0, 300),
      description: description.slice(0, 600),
      image: image.slice(0, 1500),
      siteName: metaOf(html, ['og:site_name', 'application-name']).slice(0, 120),
    });
  } catch {
    return res.status(200).json({url: url.toString()});
  } finally {
    clearTimeout(timer);
  }
}
