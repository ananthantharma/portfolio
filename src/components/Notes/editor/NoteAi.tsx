'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one button; the window is open now and then */
import {Briefcase, Check, ChevronDown, Copy, FileText, Lightbulb, ListTree, MessageCircleQuestion, PenLine, RotateCw, Sparkles, WandSparkles, X} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';

import type {ChosenText, RichTextHandle} from '../RichTextEditor';
import {useLayer} from '../shell/backCloses';
import lazyPart from '../shell/lazyPart';
import {stay, useMenu} from '../shell/Menu';
import ui from '../shell/ui.module.css';
import {AI_TITLES, AiKind, isPlain, paragraphs, promptFor} from './aiPrompts';
import styles from './note.module.css';

const AiMarkdown = lazyPart(
  () => import('../AiMarkdown'),
  () => null,
);
const ExecutiveEmail = lazyPart(() => import('../ai/ExecutiveEmail'));
const Rewrite = lazyPart(() => import('../ai/Rewrite'));

type Asked = {chosen: ChosenText | null; kind: AiKind; text: string};

/** Everything the AI can do with this note: with the chosen words, or with the whole tab. */
const NoteAi = React.memo(function NoteAi({isAdmin, note}: {isAdmin: boolean; note: React.RefObject<RichTextHandle>}) {
  const {anchor, menu, open} = useMenu();
  const isOpen = !!anchor;
  const [asked, setAsked] = useState<Asked | null>(null);
  const [isExecutive, setIsExecutive] = useState(false);
  const [rewriting, setRewriting] = useState<Asked | null>(null);

  const onOpen = (event: React.MouseEvent) => {
    const chosen = note.current?.choose() || null;
    const whole = note.current?.getText().trim() || '';
    const start = (kind: AiKind, needsChoice = false) => () => setAsked({chosen, kind, text: needsChoice || chosen ? chosen?.text || '' : whole});
    const isEmpty = !chosen && !whole;
    open(
      event,
      [
        {kind: 'heading', label: chosen ? 'With the chosen text' : 'Choose some text for these'},
        {disabled: !chosen, Icon: WandSparkles, label: 'Refine the wording', onSelect: start('refine', true)},
        {disabled: !chosen, Icon: ListTree, label: 'Organize it', onSelect: start('organize', true)},
        {disabled: !chosen, Icon: MessageCircleQuestion, label: 'Answer it as a question', onSelect: start('answer', true)},
        isAdmin && {disabled: !chosen, Icon: PenLine, label: 'Rewrite with a tone…', onSelect: () => setRewriting({chosen, kind: 'refine', text: chosen?.text || ''})},
        {kind: 'heading', label: chosen ? 'Also' : 'With the whole tab'},
        {disabled: isEmpty, Icon: FileText, label: 'Summarize', onSelect: start('summary')},
        {disabled: isEmpty, Icon: Lightbulb, label: 'Suggest improvements', onSelect: start('suggest')},
        {Icon: Briefcase, label: 'Executive email…', onSelect: () => setIsExecutive(true)},
      ],
      'AI',
      'end',
    );
  };
  const append = useCallback((html: string) => note.current?.appendHtml(html), [note]);
  /** Lists and tables of the answer as real ones; if that can't be done right now, as plain paragraphs. */
  const toHtml = (answer: string) =>
    import('../AiMarkdown')
      .then(made => made.aiMarkdownHtml(answer))
      .catch(() => paragraphs(answer));

  return (
    <>
      <button aria-expanded={isOpen} aria-haspopup="menu" aria-label="AI" className={`${ui.btn} ${styles.tool}`} data-tip={isOpen ? undefined : 'Summarize, refine, organize…'} onClick={onOpen} onMouseDown={stay} type="button">
        <Sparkles />
        <span>AI</span>
        <ChevronDown className={styles.caret} />
      </button>
      {menu}
      {asked && <AiWindow {...asked} append={append} onClose={() => setAsked(null)} />}
      {isExecutive && <ExecutiveEmail isOpen onClose={() => setIsExecutive(false)} onInsert={text => void toHtml(text).then(append)} />}
      {rewriting && <Rewrite chosen={rewriting.text} isOpen onClose={() => setRewriting(null)} onReplace={text => void toHtml(text).then(rewriting.chosen?.replace || append)} />}
    </>
  );
});
export default NoteAi;

// Asked for once a visit, then kept as they last left it
let organizing: string | null = null;

function AiWindow({append, chosen, kind, onClose, text}: Asked & {append: (html: string) => void; onClose: () => void}) {
  const box = useRef<HTMLDialogElement>(null);
  useLayer(onClose);
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isAsking, setIsAsking] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  // Organizing starts with its instructions, which can be changed
  const [prompt, setPrompt] = useState<string | null>(kind === 'organize' ? organizing : '');
  const [isEditing, setIsEditing] = useState(kind === 'organize');
  const request = useRef<AbortController>();
  const title = AI_TITLES[kind];

  const ask = useCallback(
    async (custom = '') => {
      request.current?.abort();
      const control = (request.current = new AbortController());
      setIsAsking(true);
      setError(null);
      setAnswer('');
      try {
        const res = await fetch('/api/gemini/generate', {
          body: JSON.stringify({apiKey: 'MANAGED', model: 'gemini-flash-latest', prompt: promptFor(kind, text, custom)}),
          headers: {'Content-Type': 'application/json'},
          method: 'POST',
          signal: control.signal,
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.text) throw new Error(data?.details || data?.error || 'The AI didn’t answer. Try again.');
        setAnswer(String(data.text).trim());
      } catch (e) {
        if (control.signal.aborted) return;
        setError(e instanceof Error ? e.message : 'The AI didn’t answer. Try again.');
      }
      setIsAsking(false);
    },
    [kind, text],
  );

  useEffect(() => {
    if (!box.current?.open) box.current?.showModal();
    const start = kind === 'organize' ? undefined : setTimeout(() => void ask());
    if (kind === 'organize' && organizing === null)
      fetch('/api/prompts/organize')
        .then(res => res.json())
        .then(data => setPrompt((organizing = data?.prompt || '')))
        .catch(() => setPrompt(''));
    return () => {
      clearTimeout(start);
      request.current?.abort();
    };
  }, [ask, kind]);

  const run = (e: React.FormEvent) => {
    e.preventDefault();
    organizing = prompt || '';
    void fetch('/api/prompts/organize', {body: JSON.stringify({prompt: organizing}), headers: {'Content-Type': 'application/json'}, method: 'PUT'}).catch(() => undefined);
    setIsEditing(false);
    void ask(organizing);
  };
  const html = async () => (isPlain(kind) ? paragraphs(answer) : (await import('../AiMarkdown')).aiMarkdownHtml(answer));
  const use = async (put: (made: string) => void) => {
    const made = await html();
    onClose();
    put(made);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(answer);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 1600);
    } catch {
      setError('Could not copy.');
    }
  };

  return (
    <dialog
      aria-label={title}
      className={`${ui.dialog} ${styles.ai}`}
      onCancel={e => {
        e.preventDefault();
        onClose();
      }}
      onClick={e => e.target === e.currentTarget && onClose()}
      ref={box}>
      <header>
        <Sparkles />
        <h2>{title}</h2>
        <button aria-label="Close" className={ui.iconBtn} onClick={onClose} type="button">
          <X />
        </button>
      </header>
      {isEditing ? (
        <form onSubmit={run}>
          <label htmlFor="ai-organize">Instructions for the AI. They stay as you leave them.</label>
          <textarea autoFocus className={ui.field} disabled={prompt === null} id="ai-organize" onChange={e => setPrompt(e.target.value)} placeholder={prompt === null ? 'Loading…' : 'How should the text be organized?'} rows={9} value={prompt || ''} />
          <footer>
            <button className={`${ui.btn} ${ui.outline}`} onClick={onClose} type="button">
              Cancel
            </button>
            <button className={`${ui.btn} ${ui.primary}`} disabled={!prompt?.trim()} type="submit">
              Organize
            </button>
          </footer>
        </form>
      ) : (
        <>
          <div aria-busy={isAsking} aria-live="polite" className={`${styles.answer} lex-content`} tabIndex={0}>
            {isAsking && (
              <div className={styles.thinking}>
                <p>Reading {chosen ? 'the chosen text' : 'this tab'}…</p>
                <i />
                <i />
                <i />
              </div>
            )}
            {error && <p className={styles.problem}>{error}</p>}
            {answer && (isPlain(kind) ? answer.split(/\n+/).map((line, i) => <p key={i}>{line}</p>) : <AiMarkdown text={answer} />)}
          </div>
          <footer>
            <button className={ui.btn} disabled={isAsking} onClick={() => (kind === 'organize' ? setIsEditing(true) : void ask())} type="button">
              <RotateCw />
              {kind === 'organize' ? 'Change and try again' : 'Try again'}
            </button>
            <span className={styles.gap} />
            <button className={`${ui.btn} ${ui.outline}`} disabled={!answer} onClick={() => void copy()} type="button">
              {isCopied ? <Check /> : <Copy />}
              {isCopied ? 'Copied' : 'Copy'}
            </button>
            <button className={`${ui.btn} ${chosen ? ui.outline : ui.primary}`} disabled={!answer} onClick={() => void use(append)} type="button">
              Add to the end
            </button>
            {chosen && (
              <button className={`${ui.btn} ${ui.primary}`} disabled={!answer} onClick={() => void use(chosen.replace)} type="button">
                Replace the chosen text
              </button>
            )}
          </footer>
        </>
      )}
    </dialog>
  );
}
