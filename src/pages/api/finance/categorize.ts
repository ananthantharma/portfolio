import type {NextApiRequest, NextApiResponse} from 'next';
import {getServerSession} from 'next-auth/next';
import {authOptions} from '@/lib/auth';
import {checkRateLimit, getClientIp} from '@/lib/rate-limit';

const MODEL =
  process.env.GEMINI_MODEL || process.env.GOOGLE_AI_MODEL || 'gemini-2.0-flash';
const API_KEY = process.env.GEMINI_API_KEY || '';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST']);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
  }

  const session = await getServerSession(req, res, authOptions);
  if (!session?.user?.email) {
    return res.status(401).json({error: 'Unauthorized'});
  }
  const rl = checkRateLimit(`finance-categorize:${getClientIp(req)}`, 10, 60_000);
  if (rl.limited) {
    return res.status(429).json({error: 'Too many requests. Please try again shortly.'});
  }

  const {items} = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({error: 'items must be a non-empty array'});
  }
  if (items.length > 200) {
    return res.status(400).json({error: 'Too many items (max 200)'});
  }

  if (!API_KEY) {
    return res.status(503).json({error: 'Gemini API key is not configured'});
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(
    API_KEY,
  )}`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: `You are a finance assistant for a personal budgeting app. Given a list of transactions, return a JSON object mapping each 0-based index to a category. Categories: ${CATEGORIES.join(', ')}.
Rules:
- Map every index in the input. If uncertain, use the closest category.
- Return ONLY a JSON object like {"0": "Dining & Coffee", "1": "Transport"}.
- Do not include markdown fences or commentary.
Transactions:
${items.map((t, i) => `${i}. ${String(t).slice(0, 200)}`).join('\n')}`,
              },
            ],
          },
        ],
        generationConfig: {temperature: 0.1},
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      return res.status(502).json({error: 'Gemini request failed', detail: text.slice(0, 500)});
    }

    const json = await response.json();
    const text: string = json?.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join('') || '';
    const parsed = parseJsonObject(text);
    return res.status(200).json({categories: parsed});
  } catch (err) {
    console.error('finance/categorize error:', err);
    return res.status(500).json({error: 'Internal error'});
  }
}

const CATEGORIES = [
  'Housing',
  'Utilities',
  'Transport',
  'Groceries',
  'Dining & Coffee',
  'Shopping',
  'Health & Fitness',
  'Entertainment',
  'Income',
  'Transfers',
  'Subscriptions',
  'Travel',
  'Education',
  'Insurance',
  'Other',
];

function parseJsonObject(raw: string): Record<string, string> {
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
