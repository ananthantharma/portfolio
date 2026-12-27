'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a window that is drawn only while it is open */
import {CircleCheck, SpellCheck} from 'lucide-react';
import React, {useRef, useState} from 'react';

import ui from '../shell/ui.module.css';
import AiWindow from './AiWindow';
import styles from './AiWindow.module.css';
import {askAI, MODEL_OPTIONS, readJson, ToolProps, useModel, useRun} from './ask';
import {Choice, CopyButton, Editable, TextBox} from './parts';

interface Issue {
  id: string;
  issue: string;
  quote: string;
  suggestedInstruction: string;
  type: 'clarity' | 'logic' | 'redundancy';
}
interface Check {
  critiques: Issue[];
  status: 'green' | 'red' | 'yellow';
  summary: string;
}
type Reader = 'Executive' | 'General Public' | 'Technical';

const MAX = 5000;
const READERS: {id: Reader; label: string}[] = [
  {id: 'Executive', label: 'Executive'},
  {id: 'General Public', label: 'General public'},
  {id: 'Technical', label: 'Technical'},
];
const READER_IN_WORDS: Record<Reader, string> = {
  Executive: 'a busy executive who values concise, high-impact language with clear action items',
  'General Public': 'a general audience — plain, friendly, everyday language; no jargon',
  Technical: 'a technical audience — precise terminology, well-structured, no oversimplification',
};
const VERDICTS = {green: 'Looks good', red: 'Needs work', yellow: 'Minor issues'};
const KINDS = {clarity: 'Unclear', logic: 'Logic', redundancy: 'Repeats itself'};

const refineOf = (reader: Reader, text: string) => `You are a professional writing coach specialising in grammar, clarity, and conciseness.

Rewrite the following text for ${READER_IN_WORDS[reader]}.

Rules:
- Fix all grammar, spelling, and punctuation errors.
- Improve clarity and conciseness — eliminate redundant words and phrases.
- Use professional, smart, everyday vocabulary appropriate for the audience.
- Preserve all original facts and meaning exactly.
- Output ONLY the revised text. No preamble, no labels, no explanations.

<raw_text>
${text}
</raw_text>`;
const checkOf = (text: string) => `You are a rigorous logic, clarity, and redundancy auditor.

Analyze the text below and return ONLY a valid JSON object — no markdown fences, no preamble, no trailing text.

Required schema:
{
  "status": "red" | "yellow" | "green",
  "summary": "One sentence overall verdict.",
  "critiques": [
    {
      "id": "unique-kebab-id",
      "type": "logic" | "clarity" | "redundancy",
      "quote": "The exact flawed sentence or phrase copied verbatim from the text.",
      "issue": "Concise explanation of the problem.",
      "suggestedInstruction": "A precise command describing exactly how to fix it."
    }
  ]
}

Rules:
- "status" green = no significant issues, yellow = minor, red = significant problems.
- "quote" must be an exact substring present in the provided text.
- If no issues, set critiques to an empty array [].
- Output raw JSON only — absolutely nothing else.

<refined_text>
${text}
</refined_text>`;
const fixOf = (issue: Issue, text: string) => `You are a precise text editor. Apply one specific edit to a text body.

Instructions:
1. Locate this exact quote in the text: "${issue.quote}"
2. Apply this instruction: ${issue.suggestedInstruction}
3. Return the fully updated text, maintaining original formatting and structure everywhere else.
4. Output ONLY the updated text. No preamble, no labels, no explanations.

<full_text>
${text}
</full_text>`;

const CHECKING = 'Checking the logic, the wording and repetition…';

/** Fixes the writing for a reader, then checks the result and fixes one point at a time. */
export default function StyleRefiner({isOpen, onClose}: ToolProps) {
  const [text, setText] = useState('');
  const [reader, setReader] = useState<Reader>('General Public');
  const [refined, setRefined] = useState('');
  const [check, setCheck] = useState<Check | null>(null);
  const [fixing, setFixing] = useState<string | null>(null);
  const [model, setModel] = useModel('refiner');
  const run = useRun();
  // The text as it is by now, whoever changed it last
  const now = useRef('');
  now.current = refined;
  // What to try again if it goes wrong: only the part that failed
  const last = useRef<'check' | 'refine' | Issue[]>('refine');
  if (!isOpen) return null;

  const put = (better: string) => {
    now.current = better;
    setRefined(better);
  };
  const look = async (signal: AbortSignal) => {
    const found = readJson<Check>(await askAI({model, prompt: checkOf(now.current), signal}));
    const status = String(found.status || '').toLowerCase().trim();
    setCheck({critiques: found.critiques || [], status: status in VERDICTS ? (status as Check['status']) : 'yellow', summary: found.summary || ''});
  };
  const recheck = () => {
    last.current = 'check';
    void run.start(CHECKING, async signal => {
      setCheck(null);
      await look(signal);
    });
  };
  const refine = () => {
    last.current = 'refine';
    void run.start('Rewriting it…', async (signal, say) => {
      put(await askAI({model, prompt: refineOf(reader, text), signal}));
      setCheck(null);
      last.current = 'check';
      say(CHECKING);
      await look(signal);
    });
  };
  /** One after the other: each fix goes into the text the one before it left. */
  const fix = (issues: Issue[]) => {
    const left = [...issues];
    last.current = left;
    void run
      .start(left.length > 1 ? 'Fixing them one by one…' : 'Fixing it…', async signal => {
        while (left.length) {
          const {id} = left[0];
          setFixing(id);
          put(await askAI({model, prompt: fixOf(left[0], now.current), signal}));
          left.shift();
          setCheck(was => {
            if (!was) return was;
            const critiques = was.critiques.filter(c => c.id !== id);
            return {critiques, status: critiques.length ? was.status : 'green', summary: critiques.length ? was.summary : 'All issues resolved.'};
          });
        }
      })
      .finally(() => setFixing(null));
  };
  const clear = () => {
    run.stop();
    setText('');
    setRefined('');
    setCheck(null);
  };
  return (
    <AiWindow
      Icon={SpellCheck}
      actions={<CopyButton text={refined} />}
      ask={
        <>
          <TextBox isFirst label="Your text" max={MAX} onChange={setText} placeholder="Paste a paragraph, an email or a page" value={text} />
          <Choice label="Written for" onChange={setReader} options={READERS} value={reader} />
        </>
      }
      canRun={!!text.trim() && text.length <= MAX}
      empty={{body: 'You get a cleaner version, with a list of what is still weak and a button to fix each point.', title: 'The better version appears here'}}
      goLabel="Refine and check"
      isPartial={!!refined && (!check || !!fixing)}
      model={model}
      models={MODEL_OPTIONS}
      onClear={text || refined ? clear : undefined}
      onClose={onClose}
      onModel={setModel}
      onRetry={() => (last.current === 'check' ? recheck() : last.current === 'refine' ? refine() : fix(last.current))}
      onRun={refine}
      run={run}
      subtitle="Fixes the writing, then checks it for weak logic, unclear wording and repetition."
      title="Style refiner">
      {refined && (
        <>
          <Editable isBusy={run.isBusy} label="Refined text" onChange={setRefined} value={refined} />
          <section aria-label="Check" className={styles.check}>
            {check ? (
              <>
                <header>
                  <span className={styles.verdict} data-tone={check.status}>
                    {VERDICTS[check.status]}
                  </span>
                  <p>{check.summary}</p>
                  {check.critiques.length > 1 && (
                    <button className={ui.btn} disabled={run.isBusy} onClick={() => fix(check.critiques)} type="button">
                      Fix all
                    </button>
                  )}
                  <button className={ui.btn} disabled={run.isBusy} onClick={recheck} type="button">
                    Check again
                  </button>
                </header>
                {check.critiques.length > 0 ? (
                  <ul>
                    {check.critiques.map(c => (
                      <li key={c.id}>
                        <div>
                          <q>{c.quote}</q>
                          <p>
                            <b>{KINDS[c.type] || 'Note'}.</b> {c.issue}
                          </p>
                          <small>{c.suggestedInstruction}</small>
                        </div>
                        <button className={`${ui.btn} ${ui.outline}`} disabled={run.isBusy} onClick={() => fix([c])} type="button">
                          {fixing === c.id ? 'Fixing…' : 'Fix this'}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className={styles.fine}>
                    <CircleCheck />
                    Nothing left to fix.
                  </p>
                )}
              </>
            ) : run.isBusy ? (
              <div aria-hidden className={styles.reading}>
                <i />
                <i />
              </div>
            ) : (
              <header>
                <p>This version hasn’t been checked.</p>
                <button className={ui.btn} onClick={recheck} type="button">
                  Check it
                </button>
              </header>
            )}
          </section>
        </>
      )}
    </AiWindow>
  );
}
