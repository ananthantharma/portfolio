import {NextRequest, NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth';
import {checkRateLimit, getClientIp} from '@/lib/rate-limit';
import {PDFDocument} from 'pdf-lib';

// Env var only — a hardcoded fallback key was removed (it was committed to
// the public repo and must be rotated in Google Cloud Console).
const GEMINI_KEY = process.env.GEMINI_AUTOFILL_KEY || process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || process.env.GOOGLE_AI_MODEL || 'gemini-2.0-flash';

const MAX_FILE_BYTES = 10 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  const rl = checkRateLimit(`pdf-autofill-analyze-form:${getClientIp(req)}`, 10, 60_000);
  if (rl.limited) {
    return NextResponse.json({error: 'Too many requests. Please try again shortly.'}, {status: 429});
  }
  if (!GEMINI_KEY) {
    return NextResponse.json({error: 'Gemini API key is not configured'}, {status: 503});
  }

  try {
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    if (!file) return NextResponse.json({error: 'No file provided'}, {status: 400});
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      return NextResponse.json({error: `Unsupported file type: ${file.name}`}, {status: 400});
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json({error: `${file.name} is larger than 10 MB`}, {status: 400});
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const doc = await PDFDocument.load(buf, {ignoreEncryption: true});
    const form = doc.getForm();
    const fields = form.getFields().map(f => ({
      name: f.getName(),
      type: f.constructor.name,
      required: f.isRequired?.() ?? false,
    }));

    const prompt = `You are a form-analysis assistant. A user uploaded a PDF form with the following fields:\n${JSON.stringify(fields, null, 2)}\n\nReturn a JSON object with:\n- "summary": one-sentence description of what the form is for\n- "groups": an array of logical field groups, each with "title" and "fields" (array of field names)\n- "suggestions": an array of short autofill hints (one per field, keyed by field name)\nReturn ONLY valid JSON, no markdown fences.`;

    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(GEMINI_KEY)}`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        contents: [{parts: [{text: prompt}]}],
        generationConfig: {temperature: 0.2},
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      return NextResponse.json({error: 'Gemini failed', detail: err.slice(0, 500)}, {status: 502});
    }

    const data = await res.json();
    const text: string = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join('') || '';
    const parsed = parseJsonObject(text);
    return NextResponse.json({fields, analysis: parsed});
  } catch (err) {
    console.error(err);
    return NextResponse.json({error: 'Failed to analyze form'}, {status: 500});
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
