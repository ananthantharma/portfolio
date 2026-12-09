import {NextRequest, NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth';
import {checkRateLimit, getClientIp} from '@/lib/rate-limit';
import {PDFDocument} from 'pdf-lib';

// Env var only — a hardcoded fallback key was removed (it was committed to
// the public repo and must be rotated in Google Cloud Console).
const GEMINI_KEY = process.env.GEMINI_AUTOFILL_KEY || process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || process.env.GOOGLE_AI_MODEL || 'gemini-2.0-flash';

const MAX_FILES = 5;
const MAX_FILE_BYTES = 10 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  const rl = checkRateLimit(`pdf-autofill-map-fields:${getClientIp(req)}`, 10, 60_000);
  if (rl.limited) {
    return NextResponse.json({error: 'Too many requests. Please try again shortly.'}, {status: 429});
  }
  if (!GEMINI_KEY) {
    return NextResponse.json({error: 'Gemini API key is not configured'}, {status: 503});
  }

  try {
    const formData = await req.formData();
    const files = formData.getAll('files') as File[];
    const fieldsJson = formData.get('fields');
    if (!files?.length) return NextResponse.json({error: 'No files'}, {status: 400});
    if (files.length > MAX_FILES) {
      return NextResponse.json({error: `Too many files (max ${MAX_FILES})`}, {status: 400});
    }
    for (const f of files) {
      if (!f.name.toLowerCase().endsWith('.pdf')) {
        return NextResponse.json({error: `Unsupported file type: ${f.name}`}, {status: 400});
      }
      if (f.size > MAX_FILE_BYTES) {
        return NextResponse.json({error: `${f.name} is larger than 10 MB`}, {status: 400});
      }
    }
    if (!fieldsJson || typeof fieldsJson !== 'string') return NextResponse.json({error: 'fields missing'}, {status: 400});
    const fields = JSON.parse(fieldsJson);
    const texts: {name: string; text: string}[] = [];
    for (const f of files) {
      const buf = Buffer.from(await f.arrayBuffer());
      const doc = await PDFDocument.load(buf, {ignoreEncryption: true});
      const form = doc.getForm();
      const names = form.getFields().map(field => field.getName());
      texts.push({name: f.name, text: `Fields in PDF: ${names.join(', ')}`});
    }
    const prompt = `You are a form-mapping assistant. A user uploaded PDF files with the following field names and extracted text:\n${JSON.stringify(texts, null, 2)}\n\nThe form fields to fill are:\n${JSON.stringify(fields, null, 2)}\n\nReturn a JSON object mapping each field name to the best matching value found in the uploaded documents. Use null for fields with no match. Return ONLY valid JSON, no markdown fences.`;
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(GEMINI_KEY)}`,
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          contents: [{parts: [{text: prompt}]}],
          generationConfig: {temperature: 0.1},
        }),
      },
    );
    if (!res.ok) {
      const err = await res.text();
      return NextResponse.json({error: 'Gemini failed', detail: err.slice(0, 500)}, {status: 502});
    }
    const data = await res.json();
    const text: string = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join('') || '';
    const parsed = parseJsonObject(text);
    return NextResponse.json({mapping: parsed});
  } catch (err) {
    console.error(err);
    return NextResponse.json({error: 'Failed to map fields'}, {status: 500});
  }
}

function parseJsonObject(raw: string): Record<string, any> {
  try {
    return JSON.parse(raw);
  } catch {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(raw.slice(start, end + 1));
      } catch {
        return {};
      }
    }
    return {};
  }
}
