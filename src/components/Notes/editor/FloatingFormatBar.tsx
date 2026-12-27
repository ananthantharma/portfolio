'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- shown only while words are chosen */
import {$isCodeNode} from '@lexical/code';
import {$isLinkNode} from '@lexical/link';
import {useLexicalComposerContext} from '@lexical/react/LexicalComposerContext';
import {$patchStyleText} from '@lexical/selection';
import {$findMatchingParent} from '@lexical/utils';
import {$getSelection, $isRangeSelection, FORMAT_TEXT_COMMAND, LexicalEditor, TextFormatType} from 'lexical';
import {Bold, Eraser, Highlighter, Italic, Link as LinkIcon, Strikethrough, Underline} from 'lucide-react';
import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

import {modKey} from '../shell/keys';
import {stay} from '../shell/Menu';
import styles from './editor.module.css';
import {$clearFormatting} from './EditorToolbar';
import {EDIT_LINK} from './LinkBox';

const FORMATS: Array<{Icon: React.ComponentType; format: TextFormatType; keys: string; label: string}> = [
  {format: 'bold', label: 'Bold', Icon: Bold, keys: 'B'},
  {format: 'italic', label: 'Italic', Icon: Italic, keys: 'I'},
  {format: 'underline', label: 'Underline', Icon: Underline, keys: 'U'},
  {format: 'strikethrough', label: 'Strikethrough', Icon: Strikethrough, keys: 'Shift X'},
];
type Chosen = {isLink: boolean; on: string};

/** What is chosen in the text, or null when a bar would only be in the way. */
const chosenIn = (editor: LexicalEditor): Chosen | null =>
  editor.getEditorState().read(() => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection) || selection.isCollapsed() || !selection.getTextContent().trim()) return null;
    const anchor = selection.anchor.getNode();
    if ($findMatchingParent(anchor, $isCodeNode)) return null;
    return {isLink: !!$findMatchingParent(anchor, $isLinkNode), on: FORMATS.filter(({format}) => selection.hasFormat(format)).map(({format}) => format).join()};
  });

/** The most used formatting, right above the chosen words. Phones show a bar of their own there. */
export default function FloatingFormatBar() {
  const [editor] = useLexicalComposerContext();
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [at, setAt] = useState<{left: number; top: number} | null>(null);
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.matchMedia('(pointer: coarse)').matches) return;
    let isPressed = false;
    let frame = 0;
    const look = () => {
      frame = 0;
      const root = editor.getRootElement();
      const native = window.getSelection();
      const isHere = !isPressed && !!root && root.contains(document.activeElement) && !!native?.rangeCount && !native.isCollapsed && root.contains(native.anchorNode);
      const next = isHere ? chosenIn(editor) : null;
      const box = next && native ? native.getRangeAt(0).getBoundingClientRect() : null;
      const area = root?.closest('[data-editor-scroll]')?.getBoundingClientRect();
      // Scrolled out of sight: the bar goes too
      const isSeen = !!box && (!!box.width || !!box.height) && !!area && box.bottom > area.top + 4 && box.top < area.bottom;
      setChosen(prev => (!isSeen || !next ? null : prev && prev.isLink === next.isLink && prev.on === next.on ? prev : next));
      if (isSeen && box && area) {
        const top = box.top - 44 >= area.top - 40 ? box.top - 42 : box.bottom + 8;
        const left = box.left + box.width / 2;
        setAt(prev => (prev && prev.left === left && prev.top === top ? prev : {left, top}));
      }
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(look);
    };
    const onDown = (event: PointerEvent) => {
      if (bar.current?.contains(event.target as Node)) return;
      isPressed = true;
      soon();
    };
    const onUp = () => {
      isPressed = false;
      soon();
    };
    document.addEventListener('selectionchange', soon);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('scroll', soon, true);
    document.addEventListener('focusout', soon);
    window.addEventListener('resize', soon);
    const stop = editor.registerUpdateListener(soon);
    return () => {
      cancelAnimationFrame(frame);
      stop();
      document.removeEventListener('selectionchange', soon);
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('scroll', soon, true);
      document.removeEventListener('focusout', soon);
      window.removeEventListener('resize', soon);
    };
  }, [editor]);

  // Centred over the words, but never past the edge of the window
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el || !at) return;
    el.style.left = `${Math.max(8, Math.min(at.left - el.offsetWidth / 2, window.innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${at.top}px`;
  });

  if (!chosen || !at) return null;
  const on = chosen.on.split(',');
  return createPortal(
    <div aria-label="Chosen text" className={styles.float} onMouseDown={stay} ref={bar} role="toolbar">
      {FORMATS.map(({Icon, format, keys, label}) => (
        <button aria-label={label} aria-pressed={on.includes(format)} className={styles.tool} data-tip={label} data-tip-keys={modKey(keys)} key={format} onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, format)} type="button">
          <Icon />
        </button>
      ))}
      <span className={styles.divider} />
      <button
        aria-label="Highlight"
        className={styles.tool}
        data-tip="Highlight"
        onClick={() =>
          editor.update(() => {
            const selection = $getSelection();
            if ($isRangeSelection(selection)) $patchStyleText(selection, {'background-color': '#fef08a'});
          })
        }
        type="button">
        <Highlighter />
      </button>
      <button aria-label="Link" aria-pressed={chosen.isLink} className={styles.tool} data-tip={chosen.isLink ? 'Change the link' : 'Link'} data-tip-keys={modKey('K')} onClick={() => editor.dispatchCommand(EDIT_LINK, undefined)} type="button">
        <LinkIcon />
      </button>
      <button aria-label="Clear formatting" className={styles.tool} data-tip="Clear formatting" onClick={() => editor.update($clearFormatting)} type="button">
        <Eraser />
      </button>
    </div>,
    document.body,
  );
}
