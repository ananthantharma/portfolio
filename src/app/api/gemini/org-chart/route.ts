import {GoogleGenerativeAI} from '@google/generative-ai';
import {NextResponse} from 'next/server';

import dbConnect from '@/lib/dbConnect';
import {cleanPeople, loadPeopleIndex} from '@/lib/orgCharts';
import {requireUser} from '@/lib/requireUser';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

const MODEL = 'gemini-flash-latest';

type InPerson = {
  id?: unknown;
  name?: unknown;
  role?: unknown;
  managerId?: unknown;
  bundles?: unknown;
  lobs?: unknown;
  workload?: unknown;
  comments?: unknown;
  placeholder?: unknown;
  engagement?: unknown;
  staffId?: unknown;
};

const buildPrompt = ({manager, text, replace, current, people, today}: {manager: string; text: string; replace: boolean; current: unknown[]; people: {staffId: string; name: string; role: string}[]; today: string}) => `You maintain an org chart for ${manager}'s team. Today is ${today}.
Each person has: role, who they report to, whether they are on the team full time or on a rotation, the bundles (procurement categories) and LOBs (lines of business) they cover, a short bullet list of their current workload, and a free-text comment.

${replace ? 'Build a NEW chart from scratch using only the input below. Ignore the current chart.' : 'UPDATE the current chart using the input below. Keep everything the input does not change exactly as it is.'}

${replace ? '' : `Current chart (JSON):\n${JSON.stringify(current)}\n`}
People in ${manager}'s People notebooks (use their staffId when the input names one of them, matching by name or obvious nickname):
${JSON.stringify(people)}

Input from ${manager} (a team list, notes, or an email):
"""
${text}
"""

Rules:
- Return EVERY person who should be on the chart, not only the ones that changed.${replace ? '' : '\n- Keep each existing person\'s "id". Give new people a new id like "new-1", "new-2".'}
- "managerId" is the id of the person they report to, or null for the top of the chart. Only use ids that are in your output.
- Set "staffId" to the matching staffId from the People list, or null if there is no match. Never invent a staffId.
- Remove someone only if the input clearly says they left the team or should be taken off.
- "workload": short bullet points (a few words each) of what they are working on. Update them when the input moves work between people.
- "bundles" and "lobs": short names; reuse the spellings already on the chart.
- "comments": one or two sentences of useful context, or keep the existing comment.
- "engagement": "full-time", "rotation" (someone on a rotation / secondment / temporary assignment), or "" when not stated.
- "placeholder": true for an empty box holding a spot with no named person (an open role, a vacancy, a future hire, "TBH"); its "name" is the role to fill (e.g. "Open role: Telecom Buyer") and its "staffId" is null. When the input names who fills a placeholder, turn that box into the person (placeholder false) and keep its id.
- Do not invent facts that are not in the input or the current chart.

Return ONLY valid JSON in this exact shape:
{
  "summary": "one sentence describing what you changed",
  "people": [{"id": "...", "name": "...", "role": "...", "managerId": "..." | null, "staffId": "..." | null, "placeholder": false, "engagement": "full-time" | "rotation" | "", "bundles": ["..."], "lobs": ["..."], "workload": ["..."], "comments": "..."}]
}`;

// POST: Gemini drafts a new version of a chart from pasted text. Nothing is saved; the client shows it for review.
export async function POST(req: Request) {
  const {session, error} = await requireUser('notesEnabled');
  if (error) return error;
  // Same rule as the other managed-key Gemini routes
  if (!(session.user as {googleApiEnabled?: boolean}).googleApiEnabled) {
    return NextResponse.json({success: false, error: 'Your account does not have access to the managed Google AI key.'}, {status: 403});
  }
  if (!process.env.GOOGLE_API_KEY) return NextResponse.json({success: false, error: 'Missing API key configuration'}, {status: 500});
  try {
    const body = (await req.json()) as {text?: unknown; replace?: unknown; people?: unknown};
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 60000) : '';
    if (!text) return NextResponse.json({success: false, error: 'Paste a team list, notes or an email first.'}, {status: 400});
    const replace = body.replace === true;
    const userEmail = session.user.email!;
    await dbConnect();
    const index = await loadPeopleIndex(userEmail);

    const current = replace
      ? []
      : (Array.isArray(body.people) ? (body.people as InPerson[]) : []).slice(0, 300).map(p => ({
          id: p.id,
          name: p.name,
          role: p.role,
          managerId: p.managerId ?? null,
          staffId: p.staffId ?? null,
          bundles: p.bundles,
          lobs: p.lobs,
          workload: p.workload,
          comments: p.comments,
          placeholder: p.placeholder === true,
          engagement: p.engagement || '',
        }));
    const people = index.staff.map(s => ({staffId: s._id, name: s.name, role: s.role}));
    const manager = (session.user.name || '').trim().split(/\s+/)[0] || 'Ananthan';

    const genAI = new GoogleGenerativeAI(process.env.GOOGLE_API_KEY);
    const model = genAI.getGenerativeModel({model: MODEL, generationConfig: {responseMimeType: 'application/json'}});
    const result = await model.generateContent(buildPrompt({manager, text, replace, current, people, today: new Date().toISOString().slice(0, 10)}));

    let clean = result.response.text().replace(/```json/g, '').replace(/```/g, '').trim();
    const match = clean.match(/\{[\s\S]*\}/);
    if (match) clean = match[0];
    const raw = JSON.parse(clean) as {summary?: unknown; people?: unknown};
    const cleaned = cleanPeople(raw.people, index);
    if (!cleaned.length) throw new Error('Gemini did not return anyone for the chart. Try adding more detail.');

    // Same shape the chart editor uses; the details are Gemini's draft, not the saved copies
    const linked = new Map(index.staff.map(st => [st._id, st]));
    const draft = cleaned.map(p => {
      const staffId = p.staffId ? String(p.staffId) : null;
      const st = staffId ? linked.get(staffId) : undefined;
      return {
        id: p.id,
        name: st?.name || p.name,
        role: p.role,
        managerId: p.managerId,
        bundles: p.bundles,
        lobs: p.lobs,
        workload: p.workload,
        comments: p.comments,
        placeholder: p.placeholder,
        engagement: p.engagement,
        staffId,
        sectionId: st?.sectionId || null,
        categoryId: st?.categoryId || null,
      };
    });
    const summary = typeof raw.summary === 'string' && raw.summary.trim() ? raw.summary.trim().slice(0, 400) : 'Here is the draft.';
    return NextResponse.json({success: true, data: {people: draft, summary, model: MODEL}});
  } catch (err) {
    console.error('Org chart Gemini error:', err);
    const message = err instanceof SyntaxError ? 'Could not read the AI response. Try again.' : err instanceof Error ? err.message : 'Gemini could not build the chart.';
    return NextResponse.json({success: false, error: message}, {status: 500});
  }
}
