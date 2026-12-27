'use client';
/* eslint-disable react-memo/require-memo -- they draw nothing, or one line of text */
import {$createLinkNode, TOGGLE_LINK_COMMAND} from '@lexical/link';
import {useLexicalComposerContext} from '@lexical/react/LexicalComposerContext';
import {DRAG_DROP_PASTE} from '@lexical/rich-text';
import {mergeRegister} from '@lexical/utils';
import {
  $createTextNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  COMMAND_PRIORITY_CRITICAL,
  COMMAND_PRIORITY_LOW,
  INDENT_CONTENT_COMMAND,
  KEY_DOWN_COMMAND,
  KEY_TAB_COMMAND,
  LexicalEditor,
  OUTDENT_CONTENT_COMMAND,
  PASTE_COMMAND,
} from 'lexical';
import React, {useEffect, useRef, useState} from 'react';

import {notify} from '../shell/feedback';
import {numberText} from '../shell/time';
import styles from './editor.module.css';
import {insertPictures, sortFiles} from './pictures';
import {loaded, LOADING} from './ValueSync';

/** Pasting one web address: a link on the chosen words, or the address itself as a link. */
export function LinkPaste() {
  const [editor] = useLexicalComposerContext();
  useEffect(
    () =>
      editor.registerCommand(
        PASTE_COMMAND,
        event => {
          const data = (event as ClipboardEvent).clipboardData;
          const text = data?.getData('text/plain').trim();
          if (!data || !text || !/^(https?:\/\/|www\.)[^\s]+$/i.test(text)) return false;
          // A copied link that already carries its own title pastes as it is
          if (/<a[\s>]/i.test(data.getData('text/html'))) return false;
          const selection = $getSelection();
          if (!$isRangeSelection(selection)) return false;
          event.preventDefault();
          const url = text.startsWith('http') ? text : `https://${text}`;
          if (!selection.isCollapsed()) return editor.dispatchCommand(TOGGLE_LINK_COMMAND, url);
          const link = $createLinkNode(url);
          link.append($createTextNode(text));
          selection.insertNodes([link]);
          // Go on typing after the link, not inside it
          link.selectNext();
          return true;
        },
        COMMAND_PRIORITY_LOW,
      ),
    [editor],
  );
  return null;
}

/** Pictures pasted or dropped go into the text; other files go to `onFiles`, where there is a place for them. */
export function FileDrop({onFiles}: {onFiles?: (files: File[]) => void}) {
  const [editor] = useLexicalComposerContext();
  const give = useRef(onFiles);
  give.current = onFiles;
  useEffect(() => {
    const take = (files: Iterable<File>) => {
      const {others, pictures} = sortFiles(files);
      if (pictures.length) void insertPictures(editor, pictures);
      if (!others.length) return;
      if (give.current) give.current(others);
      else notify('Only pictures can go into the text here.', {tone: 'error'});
    };
    return mergeRegister(
      editor.registerCommand(
        PASTE_COMMAND,
        event => {
          const items = Array.from((event as ClipboardEvent).clipboardData?.items || []);
          const pictures = items.filter(item => item.type.startsWith('image/'));
          // With HTML beside it (a table copied from Excel) the picture is only a preview
          if (!pictures.length || items.some(item => item.type === 'text/html')) return false;
          event.preventDefault();
          take(pictures.map(item => item.getAsFile()).filter((file): file is File => !!file));
          return true;
        },
        COMMAND_PRIORITY_LOW,
      ),
      editor.registerCommand(
        DRAG_DROP_PASTE,
        files => {
          take(files);
          return true;
        },
        COMMAND_PRIORITY_LOW,
      ),
    );
  }, [editor]);
  return null;
}

/**
 * After Esc, Tab leaves the text instead of indenting, so the keyboard is never stuck in it.
 * In a list Tab moves the whole line in, wherever the cursor is. (The rest is Lexical's own.)
 */
export function TabKey() {
  const [editor] = useLexicalComposerContext();
  useEffect(() => {
    let isLeaving = false;
    return mergeRegister(
      editor.registerCommand(
        KEY_DOWN_COMMAND,
        event => {
          if (event.key === 'Escape') isLeaving = true;
          else if (event.key !== 'Tab' && event.key !== 'Shift') isLeaving = false;
          return false;
        },
        COMMAND_PRIORITY_CRITICAL,
      ),
      editor.registerCommand(
        KEY_TAB_COMMAND,
        event => {
          if (isLeaving) {
            // Nobody else handles it, so the browser moves on
            isLeaving = false;
            return true;
          }
          const selection = $getSelection();
          if (!$isRangeSelection(selection)) return false;
          const around = selection.anchor.getNode().getParents().map(node => node.getType());
          if (!around.includes('listitem') || around.includes('tablecell')) return false;
          event.preventDefault();
          return editor.dispatchCommand(event.shiftKey ? OUTDENT_CONTENT_COMMAND : INDENT_CONTENT_COMMAND, undefined);
        },
        COMMAND_PRIORITY_CRITICAL,
      ),
    );
  }, [editor]);
  return null;
}

/** The hint in an empty text. Waits until the text is in, so it never flashes over a full note. */
export function Hint({text}: {text: string}) {
  const [editor] = useLexicalComposerContext();
  const [isLoaded, setIsLoaded] = useState(() => loaded.has(editor));
  useEffect(() => {
    if (isLoaded) return;
    if (loaded.has(editor)) return setIsLoaded(true);
    return editor.registerUpdateListener(({tags}) => {
      if (tags.has(LOADING)) setIsLoaded(true);
    });
  }, [editor, isLoaded]);
  return isLoaded ? <div className={styles.hint}>{text}</div> : null;
}

const countOf = (editor: LexicalEditor) =>
  editor.getEditorState().read(() => {
    const text = $getRoot().getTextContent();
    return {letters: text.replace(/\s/g, '').length, words: (text.match(/\S+/g) || []).length};
  });

/** How long the text is. Counted when typing pauses, not on every key. */
export const Count = React.memo(function Count() {
  const [editor] = useLexicalComposerContext();
  const [count, setCount] = useState({letters: 0, words: 0});
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const later = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => setCount(countOf(editor)), ms);
    };
    later(0);
    const stop = editor.registerUpdateListener(({dirtyElements, dirtyLeaves, tags}) => {
      if (dirtyElements.size || dirtyLeaves.size) later(tags.has(LOADING) ? 0 : 500);
    });
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [editor]);
  const minutes = Math.max(1, Math.ceil(count.words / 220));
  return (
    <span className={styles.count} data-tip={`${numberText(count.letters)} letters · ${minutes} min to read`} data-words>
      {numberText(count.words)} {count.words === 1 ? 'word' : 'words'}
    </span>
  );
});
