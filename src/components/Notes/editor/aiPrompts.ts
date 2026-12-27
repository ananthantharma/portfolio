/* The words sent to the AI for each action in a note. */

export const REFINE_PROMPT = `System: Act as a communications ghostwriter. Return ONLY the rewritten text. No intros, no outros, no quotes.

Task: Rewrite the text below into a [Professionalism: 7/10] style. Voice: Competent colleague. Clear, punchy, and natural.

Hard Constraints:

No Dashes: Never use em-dashes (—), en-dashes (–), or hyphens to connect clauses. Use periods for new sentences.

No Corporate Fluff: Never use "utilize," "facilitate," or "leverage." Use simple verbs.

No Transitions: Avoid "Moreover," "Furthermore," or "In conclusion."

Sentence Flow: Vary lengths, but prioritize short, declarative sentences.

Here is the text to rewrite:`;

export const SUMMARIZE_PROMPT = `System: Provide a concise executive summary of the following content. Bullet points are preferred for readability. Key points only.`;

export const SUGGEST_PROMPT = `System: Analyze the text and provide 3-5 concrete suggestions for improvement, clarity, expansion, or tone matching. Format as a brief checklist.`;

export type AiKind = 'answer' | 'organize' | 'refine' | 'suggest' | 'summary';

export const AI_TITLES: Record<AiKind, string> = {
  answer: 'Answer',
  organize: 'Organized text',
  refine: 'Refined text',
  suggest: 'Suggestions',
  summary: 'Summary',
};
/** These answer in plain sentences, the others in Markdown */
export const isPlain = (kind: AiKind) => kind === 'refine' || kind === 'answer';

export function promptFor(kind: AiKind, text: string, custom = '') {
  if (kind === 'answer') return text;
  const instructions = {organize: custom, refine: REFINE_PROMPT, suggest: SUGGEST_PROMPT, summary: SUMMARIZE_PROMPT}[kind];
  return `${instructions}\n\n"${text}"`;
}

/** Plain text as paragraphs for a note. */
export const paragraphs = (text: string) =>
  text
    .trim()
    .split(/\n+/)
    .map(line => `<p>${line.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`)
    .join('');
