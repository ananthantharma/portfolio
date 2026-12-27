'use client';
/* eslint-disable react-memo/require-memo -- draws nothing */
import {$generateHtmlFromNodes, $generateNodesFromDOM} from '@lexical/html';
import {useLexicalComposerContext} from '@lexical/react/LexicalComposerContext';
import {
  $createParagraphNode,
  $getRoot,
  $isDecoratorNode,
  $isElementNode,
  $setSelection,
  BLUR_COMMAND,
  CLEAR_HISTORY_COMMAND,
  COMMAND_PRIORITY_LOW,
  EditorState,
  ElementNode,
  LexicalEditor,
  LexicalNode,
} from 'lexical';
import React, {useCallback, useEffect, useRef} from 'react';
import {flushSync} from 'react-dom';

/** Marks the update that puts a stored text into the editor: it isn't an edit. */
export const LOADING = 'value-sync';
/** Which text each editor holds (the hint "Start typing" waits until it holds one) */
export const loaded = new WeakMap<LexicalEditor, string>();

export const htmlOf = (editor: LexicalEditor) => editor.read(() => $generateHtmlFromNodes(editor, null));

/** Text that isn't inside any paragraph (old or imported notes) gets one, or the editor would refuse it. */
export function $blocksOf(nodes: LexicalNode[]) {
  const blocks: LexicalNode[] = [];
  let line: ElementNode | null = null;
  nodes.forEach(node => {
    if (($isElementNode(node) || $isDecoratorNode(node)) && !node.isInline()) {
      line = null;
      blocks.push(node);
      return;
    }
    if (!line) {
      if (!node.getTextContent().trim() && !$isElementNode(node) && !$isDecoratorNode(node)) return;
      line = $createParagraphNode();
      blocks.push(line);
    }
    line.append(node);
  });
  return blocks;
}
export const $nodesFromHtml = (editor: LexicalEditor, html: string) => $blocksOf($generateNodesFromDOM(editor, new DOMParser().parseFromString(html, 'text/html')));

export interface ValueSyncProps {
  /** Which text this is: when it changes, `value` belongs to another one */
  docKey: string;
  /** Receives the function that hands over text not reported yet */
  flushRef: React.MutableRefObject<() => void>;
  onChange: (value: string, delta: null, source: 'user', editor: LexicalEditor, docKey: string) => void;
  onTyping?: (isTyping: boolean) => void;
  value: string;
}

/**
 * Keeps the editor and the page's `value` in step. Turning a whole note into HTML (pictures
 * included) is the costly part of typing, so it happens once typing pauses, and at once when
 * the editor loses focus, closes, or something outside it is pressed.
 */
export default function ValueSync({docKey, flushRef, onChange, onTyping, value}: ValueSyncProps) {
  const [editor] = useLexicalComposerContext();
  /** The text in the editor as the page knows it. `state` is how it looked when it was loaded, until it is edited. */
  const held = useRef<{html: string; key: string; state: EditorState | null} | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const isPending = useRef(false);
  const tell = useRef({onChange, onTyping});
  tell.current = {onChange, onTyping};
  const scrolled = useRef(new Map<string, number>());

  /** `isNow`: the page takes the text before the click that caused this goes on */
  const flush = useCallback(
    (isNow = false) => {
      clearTimeout(timer.current);
      // Commits keystrokes that are still on their way; the listener below notes them
      editor.read(() => undefined);
      const was = held.current;
      if (!isPending.current || !was) return;
      clearTimeout(timer.current);
      isPending.current = false;
      const html = htmlOf(editor);
      // Loading writes the same text a little differently, so compare with the loaded one
      const before = was.state ? was.state.read(() => $generateHtmlFromNodes(editor, null), {editor}) : was.html;
      if (html === before) {
        tell.current.onTyping?.(false);
        return;
      }
      held.current = {html, key: was.key, state: null};
      const report = () => tell.current.onChange(html, null, 'user', editor, was.key);
      if (isNow) flushSync(report);
      else report();
    },
    [editor],
  );

  useEffect(() => {
    flushRef.current = flush;
  }, [flush, flushRef]);

  useEffect(
    () =>
      editor.registerUpdateListener(({dirtyElements, dirtyLeaves, tags}) => {
        if ((!dirtyElements.size && !dirtyLeaves.size) || tags.has(LOADING) || !held.current) return;
        if (!isPending.current) {
          isPending.current = true;
          tell.current.onTyping?.(true);
        }
        clearTimeout(timer.current);
        timer.current = setTimeout(() => flush(), 400);
      }),
    [editor, flush],
  );

  // Not before the undo history is listening (it starts in an effect of its own)
  useEffect(() => {
    const was = held.current;
    if (was && was.key === docKey && was.html === value) return;
    const root = editor.getRootElement();
    const scroller = root?.closest<HTMLElement>('[data-editor-scroll]');
    if (was && was.key !== docKey) {
      // Another text comes in: what was typed in the one before goes out under its own name
      flush();
      if (scroller) scrolled.current.set(was.key, scroller.scrollTop);
    }
    clearTimeout(timer.current);
    isPending.current = false;
    const now = {html: value, key: docKey, state: null as EditorState | null};
    held.current = now;
    loaded.set(editor, docKey);
    // Undo must not bring back the text that was here before
    editor.dispatchCommand(CLEAR_HISTORY_COMMAND, undefined);
    // Drawn right after this effect, before the screen shows anything
    editor.update(
      () => {
        const page = $getRoot().clear();
        page.append(...$nodesFromHtml(editor, value));
        // Without this the browser would move the keyboard into the text
        if (root && root === document.activeElement) page.selectStart();
        else $setSelection(null);
      },
      {
        onUpdate: () => {
          now.state = editor.getEditorState();
          if (scroller && was?.key !== docKey) scroller.scrollTop = scrolled.current.get(docKey) || 0;
        },
        tag: [LOADING, 'skip-scroll-into-view'],
      },
    );
  }, [docKey, editor, flush, value]);

  useEffect(() => {
    const offBlur = editor.registerCommand(
      BLUR_COMMAND,
      () => {
        flush();
        return false;
      },
      COMMAND_PRIORITY_LOW,
    );
    const onLeave = () => flush();
    // Pressing Save, a tab or a menu: the text is handed over before that click runs
    const onPointerDown = (e: PointerEvent) => {
      const root = editor.getRootElement();
      if (root && e.target instanceof Node && !root.contains(e.target)) flush(true);
    };
    // First of all: whoever decides whether closing loses something needs the last words too
    window.addEventListener('beforeunload', onLeave, true);
    window.addEventListener('pagehide', onLeave, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      offBlur();
      window.removeEventListener('beforeunload', onLeave, true);
      window.removeEventListener('pagehide', onLeave, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
      flush();
    };
  }, [editor, flush]);

  return null;
}
