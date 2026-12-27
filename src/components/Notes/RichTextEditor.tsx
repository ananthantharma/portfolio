'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- the plugins below are made once and draw little or nothing */
import {TRANSFORMERS} from '@lexical/markdown';
import {AutoLinkPlugin} from '@lexical/react/LexicalAutoLinkPlugin';
import {CheckListPlugin} from '@lexical/react/LexicalCheckListPlugin';
import {ClickableLinkPlugin} from '@lexical/react/LexicalClickableLinkPlugin';
import {LexicalComposer} from '@lexical/react/LexicalComposer';
import {ContentEditable} from '@lexical/react/LexicalContentEditable';
import {EditorRefPlugin} from '@lexical/react/LexicalEditorRefPlugin';
import {LexicalErrorBoundary} from '@lexical/react/LexicalErrorBoundary';
import {HistoryPlugin} from '@lexical/react/LexicalHistoryPlugin';
import {HorizontalRulePlugin} from '@lexical/react/LexicalHorizontalRulePlugin';
import {LinkPlugin} from '@lexical/react/LexicalLinkPlugin';
import {ListPlugin} from '@lexical/react/LexicalListPlugin';
import {MarkdownShortcutPlugin} from '@lexical/react/LexicalMarkdownShortcutPlugin';
import {RichTextPlugin} from '@lexical/react/LexicalRichTextPlugin';
import {TabIndentationPlugin} from '@lexical/react/LexicalTabIndentationPlugin';
import {TablePlugin} from '@lexical/react/LexicalTablePlugin';
import {$getRoot, $getSelection, $insertNodes, $isRangeSelection, $setSelection, LexicalEditor} from 'lexical';
import React, {forwardRef, useCallback, useImperativeHandle, useMemo, useRef, useState} from 'react';

import styles from './editor/editor.module.css';
import {EDITOR_CONFIG, LINK_MATCHERS} from './editor/editorConfig';
import EditorToolbar, {TextWidth} from './editor/EditorToolbar';
import FindReplace from './editor/FindReplace';
import FloatingFormatBar from './editor/FloatingFormatBar';
import LinkBox from './editor/LinkBox';
import {Count, FileDrop, Hint, LinkPaste, TabKey} from './editor/plugins';
import SlashMenuPlugin from './editor/SlashMenuPlugin';
import ValueSync, {$nodesFromHtml, htmlOf, ValueSyncProps} from './editor/ValueSync';
import {Feedback} from './shell/feedback';
import Tooltips from './shell/Tooltips';
import {TableActionsPlugin} from './TableActionsPlugin';

export interface RichTextEditorProps {
  /** Which text this is. When it changes, `value` is loaded as another one, with an undo history of its own. */
  docKey?: string;
  /** Goes in the row under the text, beside the word count */
  footer?: React.ReactNode;
  onAttach?: () => void;
  onBlur?: () => void;
  onChange: ValueSyncProps['onChange'];
  /** Takes files other than pictures that are dropped on the text */
  onFiles?: (files: File[]) => void;
  /** Tells at once that typing has started, before the text itself is handed over */
  onTyping?: (isTyping: boolean) => void;
  placeholder?: string;
  /** Used for exported file names */
  title?: string;
  value: string;
}

/** The words chosen in the text, kept while a window is open over it. */
export interface ChosenText {
  replace: (html: string) => void;
  text: string;
}
export interface RichTextHandle {
  appendHtml: (html: string) => void;
  choose: () => ChosenText | null;
  /** Hands over text that hasn't been reported yet */
  flush: () => void;
  /** Without a place: where the cursor was last */
  focus: (place?: 'start') => void;
  getEditor: () => LexicalEditor | null;
  getHtml: () => string;
  getText: () => string;
  insertText: (text: string) => void;
}

const WIDTH_KEY = 'NOTE_EDITOR_WIDTH';
function readWidth(): TextWidth {
  try {
    const saved = localStorage.getItem(WIDTH_KEY);
    if (saved === 'column' || saved === 'full' || saved === 'page') return saved;
    return localStorage.getItem('NOTE_EDITOR_PAGE_VIEW') === 'true' ? 'page' : 'column';
  } catch {
    return 'column';
  }
}

/** The editor of notes and task pages. */
const RichTextEditor = React.memo(
  forwardRef<RichTextHandle, RichTextEditorProps>(function RichTextEditor({docKey = '', footer, onAttach, onBlur, onChange, onFiles, onTyping, placeholder, title, value}, ref) {
    const editorRef = useRef<LexicalEditor | null>(null);
    const flush = useRef<() => void>(() => undefined);
    const [width, setWidth] = useState(readWidth);
    const [finding, setFinding] = useState<{initial: string} | null>(null);

    const onWidth = useCallback((next: TextWidth) => {
      setWidth(next);
      try {
        localStorage.setItem(WIDTH_KEY, next);
        localStorage.setItem('NOTE_EDITOR_PAGE_VIEW', String(next === 'page'));
      } catch {
        // storage unavailable
      }
    }, []);
    const onFind = useCallback(() => {
      const chosen = editorRef.current?.getEditorState().read(() => $getSelection()?.getTextContent().trim()) || '';
      setFinding({initial: chosen.length <= 80 && !chosen.includes('\n') ? chosen : ''});
    }, []);
    const closeFind = useCallback(() => setFinding(null), []);
    const getHtml = useCallback(() => (editorRef.current ? htmlOf(editorRef.current) : ''), []);

    useImperativeHandle(
      ref,
      () => ({
        appendHtml(html) {
          const editor = editorRef.current;
          editor?.update(() => {
            $getRoot().append(...$nodesFromHtml(editor, html));
            $getRoot().selectEnd();
          });
        },
        choose() {
          const editor = editorRef.current;
          const selection = editor?.getEditorState().read(() => {
            const now = $getSelection();
            return $isRangeSelection(now) && !now.isCollapsed() ? {copy: now.clone(), text: now.getTextContent()} : null;
          });
          if (!editor || !selection?.text.trim()) return null;
          return {
            replace: html =>
              editor.update(() => {
                $setSelection(selection.copy.clone());
                $insertNodes($nodesFromHtml(editor, html));
              }),
            text: selection.text,
          };
        },
        flush: () => flush.current(),
        focus: place => editorRef.current?.focus(undefined, {defaultSelection: place === 'start' ? 'rootStart' : 'rootEnd'}),
        getEditor: () => editorRef.current,
        getHtml,
        getText: () => editorRef.current?.getEditorState().read(() => $getRoot().getTextContent()) || '',
        insertText: text => editorRef.current?.update(() => ($getSelection() || $getRoot().selectEnd()).insertText(text)),
      }),
      [getHtml],
    );

    // Made once: they listen to the editor themselves and needn't be redrawn with the text
    const plugins = useMemo(
      () => (
        <>
          <EditorRefPlugin editorRef={editorRef} />
          <HistoryPlugin />
          <ListPlugin />
          <CheckListPlugin />
          <TablePlugin hasCellBackgroundColor hasCellMerge hasHorizontalScroll />
          <TableActionsPlugin />
          <LinkPlugin />
          <ClickableLinkPlugin newTab />
          <AutoLinkPlugin matchers={LINK_MATCHERS} />
          <LinkPaste />
          <TabKey />
          <TabIndentationPlugin />
          <HorizontalRulePlugin />
          <MarkdownShortcutPlugin transformers={TRANSFORMERS} />
          <SlashMenuPlugin />
          <FloatingFormatBar />
          <LinkBox />
        </>
      ),
      [],
    );

    return (
      <LexicalComposer initialConfig={EDITOR_CONFIG}>
        <div className={styles.editor} onKeyDown={e => e.key === 'Escape' && closeFind()}>
          <div style={{position: 'relative', zIndex: 'var(--z-sticky)' as unknown as number}}>
            <EditorToolbar getHtml={getHtml} isFinding={!!finding} onAttach={onAttach} onFind={onFind} onWidth={onWidth} title={title} width={width} />
            {finding && <FindReplace initial={finding.initial} key={finding.initial} onClose={closeFind} />}
          </div>
          <div className={styles.scroll} data-editor-scroll data-width={width}>
            <div className={styles.sheet} data-width={width}>
              <RichTextPlugin
                ErrorBoundary={LexicalErrorBoundary}
                contentEditable={<ContentEditable aria-label={title ? `Text of ${title}` : 'Text'} className={`lex-content ${styles.text}`} onBlur={onBlur} />}
                placeholder={<Hint text={placeholder || 'Start typing, or press “/” for headings, lists, tables…'} />}
              />
            </div>
          </div>
          <div className={styles.foot}>
            {footer}
            <Count />
          </div>
          {plugins}
          <FileDrop onFiles={onFiles} />
          {/* Last: the history and the other plugins have to be listening before a text comes in */}
          <ValueSync docKey={docKey} flushRef={flush} onChange={onChange} onTyping={onTyping} value={value} />
          <Tooltips />
          <Feedback />
        </div>
      </LexicalComposer>
    );
  }),
);

export default RichTextEditor;
