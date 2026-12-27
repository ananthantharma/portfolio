'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- open now and then, one at a time */
import {useLexicalComposerContext} from '@lexical/react/LexicalComposerContext';
import {$getNearestBlockElementAncestorOrThrow} from '@lexical/utils';
import {$createRangeSelection, $getNodeByKey, $getRoot, $setSelection, TextNode} from 'lexical';
import {CaseSensitive, ChevronDown, ChevronUp, X} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';

import ui from '../shell/ui.module.css';
import styles from './editor.module.css';

type Spot = {key: string; offset: number};
type Match = {end: Spot; start: Spot};

/** Every place the words appear, also where formatting splits them into pieces. */
function $find(query: string, isExact: boolean): Match[] {
  const wanted = isExact ? query : query.toLowerCase();
  if (!wanted) return [];
  const lines = new Map<string, TextNode[]>();
  $getRoot()
    .getAllTextNodes()
    .forEach(node => {
      const line = $getNearestBlockElementAncestorOrThrow(node).getKey();
      const pieces = lines.get(line);
      if (pieces) pieces.push(node);
      else lines.set(line, [node]);
    });
  const found: Match[] = [];
  lines.forEach(pieces => {
    let text = '';
    const starts = pieces.map(piece => {
      const at = text.length;
      text += piece.getTextContent();
      return at;
    });
    if (!isExact) text = text.toLowerCase();
    // The start belongs to the piece that begins there, the end to the piece that stops there
    const spot = (at: number, isEnd: boolean): Spot => {
      let i = starts.length - 1;
      while (i > 0 && (isEnd ? starts[i] >= at : starts[i] > at)) i--;
      return {key: pieces[i].getKey(), offset: at - starts[i]};
    };
    for (let at = text.indexOf(wanted); at !== -1; at = text.indexOf(wanted, at + wanted.length)) found.push({end: spot(at + wanted.length, true), start: spot(at, false)});
  });
  return found;
}

/** Colours places in the text without changing it (styles: src/globalStyles.scss). */
export const paint = (name: 'note-chosen' | 'note-find' | 'note-find-current', ranges: Range[]) => {
  const {Highlight} = window as unknown as {Highlight?: new (...ranges: Range[]) => unknown};
  const marks = (CSS as unknown as {highlights?: Map<string, unknown>}).highlights;
  if (!Highlight || !marks) return;
  if (ranges.length) marks.set(name, new Highlight(...ranges));
  else marks.delete(name);
};

/** Find and replace, in the corner of the text. Enter goes to the next one, Shift+Enter back, Esc closes. */
export default function FindReplace({initial, onClose}: {initial: string; onClose: () => void}) {
  const [editor] = useLexicalComposerContext();
  const [query, setQuery] = useState(initial);
  const [replacement, setReplacement] = useState('');
  const [isExact, setIsExact] = useState(false);
  const [matches, setMatches] = useState<Match[]>([]);
  const [at, setAt] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.select(), []);

  useEffect(() => {
    const look = () => {
      const found = editor.getEditorState().read(() => $find(query, isExact));
      setMatches(found);
      setAt(i => (found.length ? Math.min(i, found.length - 1) : 0));
    };
    look();
    return editor.registerUpdateListener(({dirtyElements, dirtyLeaves}) => {
      if (dirtyElements.size || dirtyLeaves.size) look();
    });
  }, [editor, isExact, query]);

  const rangeOf = useCallback(
    ({end, start}: Match) => {
      const range = document.createRange();
      const place = ({key, offset}: Spot, set: (node: Node, offset: number) => void) => {
        const el = editor.getElementByKey(key);
        const text = el && document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
        if (text) set(text, Math.min(offset, text.textContent?.length || 0));
        return !!text;
      };
      return place(start, (node, offset) => range.setStart(node, offset)) && place(end, (node, offset) => range.setEnd(node, offset)) ? range : null;
    },
    [editor],
  );
  useEffect(() => {
    const ranges = matches.map(rangeOf);
    paint('note-find', ranges.filter((range): range is Range => !!range));
    paint('note-find-current', ranges[at] ? [ranges[at] as Range] : []);
    return () => {
      paint('note-find', []);
      paint('note-find-current', []);
    };
  }, [at, matches, rangeOf]);

  const go = (to: number) => {
    if (!matches.length) return;
    const next = (to + matches.length) % matches.length;
    setAt(next);
    editor.getElementByKey(matches[next].start.key)?.scrollIntoView({behavior: 'smooth', block: 'center'});
  };
  const $choose = ({end, start}: Match) => {
    if (!$getNodeByKey(start.key) || !$getNodeByKey(end.key)) return null;
    const selection = $createRangeSelection();
    selection.anchor.set(start.key, start.offset, 'text');
    selection.focus.set(end.key, end.offset, 'text');
    $setSelection(selection);
    return selection;
  };
  // From the last to the first, so the places still to come don't move
  const replace = (which: Match[]) => {
    editor.update(() => {
      [...which].reverse().forEach(match => $choose(match)?.insertText(replacement));
      $setSelection(null);
    });
    // The pressed button switches itself off when nothing is left, and would drop the keyboard
    if (which.length === matches.length) field.current?.focus();
  };
  /** Leaves with the found words chosen, ready to be written over */
  const close = () => {
    onClose();
    const current = matches[at];
    if (current) editor.update(() => void $choose(current));
    editor.focus();
  };

  return (
    <form
      aria-label="Find in this note"
      className={styles.find}
      onKeyDown={e => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onSubmit={e => e.preventDefault()}
      role="search">
      <div>
        <span className={styles.findField}>
          <input
            aria-label="Find"
            autoComplete="off"
            autoFocus
            className={ui.field}
            onChange={e => {
              setQuery(e.target.value);
              setAt(0);
            }}
            onKeyDown={e => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              go(at + (e.shiftKey ? -1 : 1));
            }}
            placeholder="Find in this note"
            ref={field}
            type="text"
            value={query}
          />
          <output aria-live="polite">{query ? (matches.length ? `${at + 1} of ${matches.length}` : 'None') : ''}</output>
        </span>
        <button aria-label="Match capital letters" aria-pressed={isExact} className={ui.iconBtn} data-tip="Match capital letters" onClick={() => setIsExact(v => !v)} type="button">
          <CaseSensitive />
        </button>
        <button aria-label="Previous" className={ui.iconBtn} data-tip="Previous" data-tip-keys="Shift Enter" disabled={!matches.length} onClick={() => go(at - 1)} type="button">
          <ChevronUp />
        </button>
        <button aria-label="Next" className={ui.iconBtn} data-tip="Next" data-tip-keys="Enter" disabled={!matches.length} onClick={() => go(at + 1)} type="button">
          <ChevronDown />
        </button>
        <button aria-label="Close" className={ui.iconBtn} data-tip="Close" data-tip-keys="Esc" onClick={close} type="button">
          <X />
        </button>
      </div>
      <div>
        <input aria-label="Replace with" autoComplete="off" className={ui.field} onChange={e => setReplacement(e.target.value)} placeholder="Replace with" type="text" value={replacement} />
        <button className={`${ui.btn} ${ui.outline}`} disabled={!matches.length} onClick={() => replace(matches.slice(at, at + 1))} type="button">
          Replace
        </button>
        <button className={`${ui.btn} ${ui.outline}`} disabled={!matches.length} onClick={() => replace(matches)} type="button">
          Replace all
        </button>
      </div>
    </form>
  );
}
