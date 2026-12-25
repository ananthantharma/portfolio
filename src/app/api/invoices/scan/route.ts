import {NextResponse} from 'next/server';

import {analyzeInvoice} from '@/lib/gemini';
import {mayScanInvoices, parseScanReply} from '@/lib/invoices';
import {requireUser, serverGeminiKey} from '@/lib/requireUser';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

const MAX_BYTES = 4 * 1024 * 1024; // the page and the phone shrink pictures well under this before sending

/** POST multipart `file` (a picture of a bill) → the fields Gemini read from it. Nothing is saved here. */
export async function POST(req: Request) {
  const guard = await requireUser('invoiceEnabled');
  if (guard.error) return guard.error;
  const user = guard.session.user!;
  if (!mayScanInvoices(user.email!, user.googleApiEnabled)) {
    return NextResponse.json({success: false, error: 'Reading invoices with AI is not turned on for your account.'}, {status: 403});
  }
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof Blob) || !file.size) return NextResponse.json({success: false, error: 'Send a picture of the invoice.'}, {status: 400});
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)) return NextResponse.json({success: false, error: 'Send a JPG, PNG or WEBP picture.'}, {status: 400});
  if (file.size > MAX_BYTES) return NextResponse.json({success: false, error: 'That picture is too big to read. Try a smaller one.'}, {status: 413});
  const apiKey = serverGeminiKey();
  if (!apiKey) return NextResponse.json({success: false, error: 'The AI key is not set up on the server.'}, {status: 500});
  try {
    const base64 = Buffer.from(await file.arrayBuffer()).toString('base64');
    const data = parseScanReply(await analyzeInvoice(apiKey, base64, file.type));
    if (!data) return NextResponse.json({success: false, error: 'Couldn’t read that invoice. Try a clearer picture.'}, {status: 422});
    return NextResponse.json({success: true, data});
  } catch (e) {
    console.error('Invoice scan failed:', e);
    return NextResponse.json({success: false, error: 'Gemini could not read the picture just now. Try again.'}, {status: 502});
  }
}
