import {GoogleGenerativeAI} from '@google/generative-ai';
import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';

import {authOptions} from '@/lib/auth';
import {isGrantedAccount} from '@/lib/requireUser';
import {cleanVoiceInput, normalizeVoiceTasks, voicePrompt} from '@/lib/voiceTasks';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Phone app: turn a spoken transcript into proposed tasks (the user reviews them before saving). */
export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return NextResponse.json({success: false, error: 'Unauthorized'}, {status: 401});
  if (!isGrantedAccount(session)) return NextResponse.json({success: false, error: 'AI features are not turned on for your account.'}, {status: 403});

  const input = cleanVoiceInput(await req.json().catch(() => null));
  if (!input) return NextResponse.json({success: false, error: 'Nothing was said.'}, {status: 400});
  if (!process.env.GOOGLE_API_KEY)
    return NextResponse.json({success: false, error: 'Missing API key configuration'}, {status: 500});

  try {
    const model = new GoogleGenerativeAI(process.env.GOOGLE_API_KEY).getGenerativeModel({
      model: 'gemini-flash-latest',
      generationConfig: {responseMimeType: 'application/json', temperature: 0.2},
    });
    const result = await model.generateContent(voicePrompt(input.text, input.today, input.timeZone));
    let text = result.response
      .text()
      .replace(/```json|```/g, '')
      .trim();
    const match = text.match(/[[{][\s\S]*[\]}]/);
    if (match) text = match[0];
    const tasks = normalizeVoiceTasks(JSON.parse(text));
    return NextResponse.json({success: true, data: {tasks}});
  } catch (error) {
    console.error('Voice tasks error:', error);
    return NextResponse.json({success: false, error: 'Could not turn that into tasks'}, {status: 502});
  }
}
