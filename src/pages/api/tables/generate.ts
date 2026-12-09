import type {NextApiRequest, NextApiResponse} from 'next';
import {getServerSession} from 'next-auth/next';
import {authOptions} from '@/lib/auth';
import {checkRateLimit, getClientIp} from '@/lib/rate-limit';

const MODEL =
  process.env.GEMINI_MODEL || process.env.GOOGLE_AI_MODEL || 'gemini-2.0-flash';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST']);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
  }

  const session = await getServerSession(req, res, authOptions);
  if (!session?.user?.email) {
    return res.status(401).json({error: 'Unauthorized'});
  }
  // Gemini calls are expensive: 10 generations per minute per IP.
  const rl = checkRateLimit(`tables-generate:${getClientIp(req)}`, 10, 60_000);
  if (rl.limited) {
    return res.status(429).json({error: 'Too many requests. Please try again shortly.'});
  }

  const {columns, rows, apiKey, prompt} = req.body || {};
  if (!Array.isArray(columns) || columns.length === 0) {
    return res.status(400).json({error: 'columns must be a non-empty array'});
  }
  if (!Array.isArray(rows)) {
    return res.status(400).json({error: 'rows must be an array'});
  }
  const key = typeof apiKey === 'string' && apiKey.trim() ? apiKey.trim() : process.env.GEMINI_API_KEY || '';
  if (!key) {
    return res.status(503).json({error: 'Gemini API key is not configured'});
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(
    key,
  )}`;

  const userPrompt =
    typeof prompt === 'string' && prompt.trim()
      ? prompt.trim().slice(0, 4000)
      : 'Fill in missing or empty cells sensibly based on the other columns. Keep existing non-empty values unchanged.';

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: `You are a table assistant. Columns: ${JSON.stringify(columns)}.
User instruction: ${userPrompt}
Current rows (JSON array of objects):
${JSON.stringify(rows).slice(0, 20000)}
Return ONLY a JSON array of row objects with exactly the given columns, same length as the input rows. Do not include markdown fences or commentary.`,
              },
            ],
          },
        ],
        generationConfig: {temperature: 0.2},
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      return res.status(502).json({error: 'Gemini request failed', detail: text.slice(0, 500)});
    }

    const json = await response.json();
    const text: string = json?.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join('') || '';
    const parsed = parseJsonArray(text);
    return res.status(200).json({rows: parsed});
  } catch (err) {
    console.error('tables/generate error:', err);
    return res.status(500).json({error: 'Internal error'});
  }
}

function parseJsonArray(raw: string): unknown[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    const start = raw.indexOf('[');
    const end = raw.lastIndexOf(']');
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(raw.slice(start, end + 1));
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  }
}
