'use client';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';

export type Provider = 'gemini' | 'openai';
export interface ModelOption {
  id: string;
  label: string;
  provider: Provider;
  supportsImages: boolean;
}

/** The models the AI tools offer. */
export const MODEL_OPTIONS: ModelOption[] = [
  {id: 'gemini-pro-latest', label: 'Gemini Pro', provider: 'gemini', supportsImages: true},
  {id: 'gemini-flash-latest', label: 'Gemini Flash', provider: 'gemini', supportsImages: true},
  {id: 'gemini-flash-lite-latest', label: 'Gemini Flash Lite', provider: 'gemini', supportsImages: true},
  {id: 'gpt-4o', label: 'GPT-5.2', provider: 'openai', supportsImages: false},
  {id: 'gpt-4o-mini', label: 'GPT-5 mini', provider: 'openai', supportsImages: false},
  {id: 'gpt-3.5-turbo', label: 'GPT-5 nano', provider: 'openai', supportsImages: false},
];
export const DEFAULT_MODEL = MODEL_OPTIONS[1];
// eslint-disable-next-line react-memo/require-memo -- a list, not a component
export const PICTURE_MODELS = MODEL_OPTIONS.filter(m => m.supportsImages);

const FAILED = 'The AI didn’t answer. Try again.';
/** Google's errors start with a web address and a code; what matters comes after them. */
const plainly = (text: string) =>
  text
    .replace(/^\[GoogleGenerativeAI Error\]:\s*(Error fetching from \S+:?\s*)?/, '')
    .replace(/^\[\d{3}[^\]]*\]\s*/, '')
    .slice(0, 300);

/** The text of an answer, or an error that says what went wrong. */
export async function readAnswer(res: Response): Promise<string> {
  const data = await res.json().catch(() => null);
  if (res.ok && data?.text) return String(data.text).trim();
  if (res.status === 413) throw new Error('That is too much to send at once. Try a smaller part.');
  throw new Error((!res.ok && plainly(String(data?.details || data?.error || ''))) || FAILED);
}

interface Question {
  attachments?: {content: string; mimeType: string; type: 'image'}[];
  model: ModelOption;
  prompt: string;
  signal?: AbortSignal;
  /** How it should behave, kept apart from the text to work on */
  system?: string;
}
export async function askAI({attachments, model, prompt, signal, system}: Question): Promise<string> {
  const isGemini = model.provider === 'gemini';
  const body = isGemini
    ? {apiKey: 'MANAGED', attachments, model: model.id, prompt, systemInstruction: system}
    : {apiKey: 'MANAGED', messages: [...(system ? [{content: system, role: 'system'}] : []), {content: prompt, role: 'user'}], model: model.id};
  const res = await fetch(`/api/${isGemini ? 'gemini' : 'openai'}/generate`, {body: JSON.stringify(body), headers: {'Content-Type': 'application/json'}, method: 'POST', signal});
  return readAnswer(res);
}

/** An answer that should be JSON, whatever the model wrapped around it. */
export function readJson<T>(answer: string): T {
  const from = answer.indexOf('{');
  const to = answer.lastIndexOf('}');
  try {
    return JSON.parse(answer.slice(from, to + 1)) as T;
  } catch {
    throw new Error('The answer came back in a form that can’t be read. Try again, or pick a stronger model.');
  }
}

export interface Run {
  error: string | null;
  isBusy: boolean;
  /** Starts something; whatever was still running is dropped */
  start: (step: string, work: (signal: AbortSignal, say: (step: string) => void) => Promise<void>) => Promise<void>;
  /** What it is doing now */
  step: string | null;
  stop: () => void;
}
/** One request (or a row of them) at a time, with what it is doing, what went wrong, and a way to stop it. */
export function useRun(): Run {
  const [state, setState] = useState<{error: string | null; step: string | null}>({error: null, step: null});
  const request = useRef<AbortController>();
  useEffect(() => () => request.current?.abort(), []);
  const start = useCallback<Run['start']>(async (step, work) => {
    request.current?.abort();
    const {signal} = (request.current = new AbortController());
    const say = (next: string) => !signal.aborted && setState({error: null, step: next});
    say(step);
    try {
      await work(signal, say);
      if (!signal.aborted) setState({error: null, step: null});
    } catch (cause) {
      if (!signal.aborted) setState({error: cause instanceof TypeError ? 'You seem to be offline. Try again.' : cause instanceof Error ? cause.message : FAILED, step: null});
    }
  }, []);
  const stop = useCallback(() => {
    request.current?.abort();
    setState({error: null, step: null});
  }, []);
  return useMemo(() => ({...state, isBusy: state.step !== null, start, stop}), [start, state, stop]);
}

/** The model a tool uses. Each tool remembers its own. */
export function useModel(tool: string, models = MODEL_OPTIONS) {
  const key = `AI_MODEL_${tool}`;
  const [model, setModel] = useState(() => {
    try {
      const saved = localStorage.getItem(key);
      return models.find(m => m.id === saved) || DEFAULT_MODEL;
    } catch {
      return DEFAULT_MODEL;
    }
  });
  const pick = useCallback(
    (next: ModelOption) => {
      setModel(next);
      try {
        localStorage.setItem(key, next.id);
      } catch {
        // storage unavailable
      }
    },
    [key],
  );
  return [model, pick] as const;
}

/** Every AI tool stays loaded after its first opening, so what you typed is still there. */
export interface ToolProps {
  isOpen: boolean;
  onClose: () => void;
}
