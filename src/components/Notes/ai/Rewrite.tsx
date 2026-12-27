'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a window that is drawn only while it is open */
import {Check, PenLine} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';

import {notify} from '../shell/feedback';
import ui from '../shell/ui.module.css';
import {useMedia} from '../useMedia';
import AiWindow from './AiWindow';
import styles from './AiWindow.module.css';
import {askAI, MODEL_OPTIONS, ToolProps, useModel, useRun} from './ask';
import {Choice, CopyButton, More, TextBox, Written} from './parts';

type Reader = 'External Vendor' | 'Peer' | 'Senior Leadership';
type Tone = 'confidence' | 'directness' | 'length' | 'professionalism' | 'technicalDensity' | 'urgency' | 'warmth';
type Rule = 'negotiationPivot' | 'noBulletPoints' | 'noGreetings' | 'noSemicolons' | 'noTables';
type Settings = Record<Rule, boolean> & Record<Tone, number> & {audience: Reader};

const READERS: {id: Reader; label: string}[] = [
  {id: 'Peer', label: 'Peer'},
  {id: 'Senior Leadership', label: 'Senior leadership'},
  {id: 'External Vendor', label: 'External vendor'},
];
const TONES: {high: string; id: Tone; label: string; low: string}[] = [
  {high: 'Formal', id: 'professionalism', label: 'Professionalism', low: 'Casual'},
  {high: 'Blunt', id: 'directness', label: 'Directness', low: 'Soft'},
  {high: 'Friendly', id: 'warmth', label: 'Warmth', low: 'Cold'},
  {high: 'In depth', id: 'length', label: 'Length', low: 'Concise'},
  {high: 'Assertive', id: 'confidence', label: 'Confidence', low: 'Tentative'},
  {high: 'Critical', id: 'urgency', label: 'Urgency', low: 'Relaxed'},
  {high: 'Expert', id: 'technicalDensity', label: 'Technical detail', low: 'Simple'},
];
const RULES: {asked: string; hint?: string; id: Rule; label: string}[] = [
  {asked: 'Do not use bullet points.', id: 'noBulletPoints', label: 'No bullet points'},
  {asked: 'Start immediately without intro phrases (e.g., no "Hi", "Dear Team").', id: 'noGreetings', label: 'No greetings'},
  {asked: 'Do not use semicolons (;) or em-dashes (—).', id: 'noSemicolons', label: 'No semicolons or dashes'},
  {asked: 'Do NOT use Markdown tables. Use lists or plain text.', id: 'noTables', label: 'No tables'},
  {
    asked: 'Negotiation Pivot: Rewrite any firm demands into "collaborative requests" to maintain vendor relationships.',
    hint: 'Turns firm demands into requests, to keep the relationship',
    id: 'negotiationPivot',
    label: 'Negotiation pivot',
  },
];
const USUAL: Settings = {
  audience: 'Peer',
  confidence: 5,
  directness: 5,
  length: 5,
  negotiationPivot: false,
  noBulletPoints: false,
  noGreetings: false,
  noSemicolons: true,
  noTables: true,
  professionalism: 7,
  technicalDensity: 5,
  urgency: 5,
  warmth: 5,
};
const KEY = 'REWRITE_SETTINGS';
function readSettings(): Settings {
  try {
    return {...USUAL, ...JSON.parse(localStorage.getItem(KEY) || '{}')};
  } catch {
    return USUAL;
  }
}

const promptOf = (s: Settings, text: string) => `System: You are a strict text rewriting engine.
Return ONLY the rewritten text.
Do NOT include any introduction, explanation, summary, or headers.
Do NOT say "Here is the rewritten text".
${s.noTables ? 'Do NOT use Markdown tables. Use lists or plain text.' : 'For structured data or comparisons, you MUST use Markdown tables.'}
Just output the result.

Task: Rewrite the following text for a [${s.audience}].

Professionalism: ${s.professionalism}/10
Directness: ${s.directness}/10
Warmth: ${s.warmth}/10
Length: ${s.length}/10
Confidence: ${s.confidence}/10 (1="Tentative/Unsure: It seems like...", 10="Assertive/Definitive: We have identified...")
Urgency: ${s.urgency}/10 (1="Relaxed", 10="Critical/Immediate")
Technical Density: ${s.technicalDensity}/10 (1="Layman/Simple", 10="Expert/Dense")

Mandatory Constraints:
${RULES.filter(rule => s[rule.id]).map(rule => `- ${rule.asked}\n`).join('')}

Text to rewrite:
"${text}"`;

interface Props extends ToolProps {
  /** Rewriting words from a note: they are filled in, and the result can take their place */
  chosen?: string;
  onReplace?: (text: string) => void;
}

/** Rewrites a text for whoever will read it: seven dials for the tone, and rules to keep to. */
export default function Rewrite({chosen = '', isOpen, onClose, onReplace}: Props) {
  const [text, setText] = useState(chosen);
  const [settings, setSettings] = useState(readSettings);
  const [answer, setAnswer] = useState('');
  const [model, setModel] = useModel('rewrite');
  const run = useRun();
  // What it should always keep in mind; saved for every rewrite, here and in notes. Null until it has arrived
  const [words, setWords] = useState<string | null>(null);
  const [saved, setSaved] = useState('');
  const arriving = useRef<Promise<string>>();
  const isPhone = useMedia('(max-width: 720px)');

  useEffect(() => {
    arriving.current = fetch('/api/prompts/rewrite')
      .then(res => res.json())
      .then(({prompt = ''}) => {
        setSaved(prompt);
        setWords(now => now ?? prompt);
        return prompt;
      })
      .catch(() => '');
  }, []);
  if (!isOpen) return null;

  const change = (part: Partial<Settings>) => {
    const next = {...settings, ...part};
    setSettings(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // storage unavailable
    }
  };
  const save = async () => {
    const res = await fetch('/api/prompts/rewrite', {body: JSON.stringify({prompt: words}), headers: {'Content-Type': 'application/json'}, method: 'PUT'}).catch(() => null);
    if (res?.ok) setSaved(words ?? '');
    else notify('The instructions weren’t saved. Try again.', {tone: 'error'});
  };
  const ask = () =>
    run.start('Rewriting it…', async signal => {
      const system = words ?? (await arriving.current);
      setAnswer(await askAI({model, prompt: promptOf(settings, text), signal, system: system || undefined}));
    });
  const clear = () => {
    run.stop();
    setText('');
    setAnswer('');
  };
  const isUsual = (Object.keys(USUAL) as (keyof Settings)[]).every(key => settings[key] === USUAL[key]);

  return (
    <AiWindow
      Icon={PenLine}
      actions={
        <>
          <CopyButton isMarkdown text={answer} />
          {onReplace && (
            <button
              className={ui.btn}
              onClick={() => {
                onReplace(answer);
                onClose();
              }}
              type="button">
              Replace the chosen text
            </button>
          )}
        </>
      }
      ask={
        <>
          <TextBox isFirst={!chosen} label="Text to rewrite" onChange={setText} placeholder="Paste an email, a message or a paragraph" value={text} />
          <Choice label="Who reads it" onChange={audience => change({audience})} options={READERS} value={settings.audience} />
          <More isOpen={!isPhone} label="Tone">
            <div className={styles.tones}>
              {TONES.map(({high, id, label, low}) => {
                const at = settings[id];
                const word = at < 5 ? low : at > 6 ? high : 'Balanced';
                return (
                  <label key={id}>
                    <span>{label}</span>
                    <input aria-valuetext={`${at} of 10, ${word}`} max={10} min={1} onChange={e => change({[id]: Number(e.target.value)})} style={{['--at' as string]: `${((at - 1) / 9) * 100}%`}} type="range" value={at} />
                    <small>
                      <b>{at}</b> {word}
                    </small>
                  </label>
                );
              })}
            </div>
          </More>
          <div>
            <div className={styles.label}>
              <span>Rules</span>
              {!isUsual && (
                <button onClick={() => change(USUAL)} type="button">
                  Reset tone and rules
                </button>
              )}
            </div>
            <div className={styles.chips}>
              {RULES.map(rule => (
                <button aria-pressed={settings[rule.id]} data-tip={rule.hint} key={rule.id} onClick={() => change({[rule.id]: !settings[rule.id]})} type="button">
                  {settings[rule.id] && <Check />}
                  {rule.label}
                </button>
              ))}
            </div>
          </div>
          <More label="Instructions for the AI">
            <textarea aria-label="Instructions for the AI" className={ui.field} onChange={e => setWords(e.target.value)} rows={4} value={words ?? ''} />
            {!!words?.trim() && words !== saved && (
              <button className={`${ui.btn} ${ui.outline}`} onClick={() => void save()} type="button">
                Save instructions
              </button>
            )}
          </More>
        </>
      }
      canRun={!!text.trim()}
      empty={{body: 'Set who reads it and how it should sound. Your settings stay as you leave them.', title: 'The new version appears here'}}
      goLabel="Rewrite"
      model={model}
      models={MODEL_OPTIONS}
      onClear={text || answer ? clear : undefined}
      onClose={onClose}
      onModel={setModel}
      onRun={() => void ask()}
      run={run}
      size="large"
      subtitle="Set the tone and the rules, and get your text back for the person who will read it."
      title="Rewrite">
      {answer && <Written text={answer} />}
    </AiWindow>
  );
}
