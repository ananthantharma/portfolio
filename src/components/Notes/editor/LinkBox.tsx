'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a small form, open now and then */
import {$isLinkNode, LinkNode, TOGGLE_LINK_COMMAND} from '@lexical/link';
import {useLexicalComposerContext} from '@lexical/react/LexicalComposerContext';
import {$findMatchingParent} from '@lexical/utils';
import {$createTextNode, $getNodeByKey, $getSelection, $isRangeSelection, $setSelection, BaseSelection, COMMAND_PRIORITY_LOW, createCommand, LexicalCommand} from 'lexical';
import {ExternalLink, Unlink} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';

import {Popover} from '../shell/Menu';
import ui from '../shell/ui.module.css';
import styles from './editor.module.css';
import {asLink} from './editorConfig';
import {paint} from './FindReplace';

/** Asks for a web address for the chosen words, or changes the link the cursor is in. */
export const EDIT_LINK: LexicalCommand<void> = createCommand('EDIT_LINK');

type Asked = {at: {x: number; y: number}; linkKey: string | null; selection: BaseSelection; url: string};

export default function LinkBox() {
  const [editor] = useLexicalComposerContext();
  const [asked, setAsked] = useState<Asked | null>(null);

  useEffect(() => {
    const ask = () => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) return;
      const link = $findMatchingParent(selection.anchor.getNode(), $isLinkNode) as LinkNode | null;
      const native = window.getSelection();
      const range = native?.rangeCount ? native.getRangeAt(0) : null;
      const box = range?.getBoundingClientRect();
      // The words stay marked while the address is typed
      if (range && !range.collapsed) paint('note-chosen', [range.cloneRange()]);
      const line = editor.getElementByKey(selection.anchor.getNode().getKey())?.getBoundingClientRect();
      const near = box && (box.width || box.height) ? box : line;
      setAsked({at: {x: near?.left || 80, y: near?.bottom || 160}, linkKey: link?.getKey() || null, selection: selection.clone(), url: link?.getURL() || ''});
    };
    let timer: ReturnType<typeof setTimeout>;
    const off = editor.registerCommand(
      EDIT_LINK,
      () => {
        // A moment later: only then does the editor know about words chosen with the key before this one
        clearTimeout(timer);
        timer = setTimeout(() => editor.read(ask));
        return true;
      },
      COMMAND_PRIORITY_LOW,
    );
    return () => {
      clearTimeout(timer);
      off();
    };
  }, [editor]);
  // The text takes the keyboard back as the command ends, so the field asks for it after that
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!asked) return undefined;
    const timer = setTimeout(() => field.current?.focus());
    return () => clearTimeout(timer);
  }, [asked]);
  if (!asked) return null;

  const close = () => {
    setAsked(null);
    paint('note-chosen', []);
    editor.focus();
  };
  const finish = (url: string | null) => {
    editor.update(() => {
      const link = asked.linkKey ? $getNodeByKey(asked.linkKey) : null;
      if ($isLinkNode(link)) {
        if (url) link.setURL(url);
        else {
          link.getChildren().forEach(child => link.insertBefore(child));
          link.remove();
        }
        return;
      }
      // The words chosen when it was asked, whatever happened to the cursor since
      if (asked.selection.getNodes().every(node => $getNodeByKey(node.getKey()))) $setSelection(asked.selection.clone());
      const selection = $getSelection();
      if (!url || !$isRangeSelection(selection)) return;
      // Nothing chosen: the address itself becomes the text
      if (selection.isCollapsed()) {
        const node = new LinkNode(url);
        node.append($createTextNode(url.replace(/^(https?:\/\/|mailto:)/, '')));
        selection.insertNodes([node]);
        node.selectNext();
      } else editor.dispatchCommand(TOGGLE_LINK_COMMAND, url);
    });
    close();
  };

  return (
    <Popover anchor={asked.at} label="Link" onClose={close} sheet={false}>
      <form
        className={styles.linkBox}
        onSubmit={e => {
          e.preventDefault();
          const text = String(new FormData(e.currentTarget).get('url') || '').trim();
          finish(text ? asLink(text) : null);
        }}>
        <input aria-label="Web address" autoComplete="off" className={ui.field} defaultValue={asked.url} name="url" onFocus={e => e.currentTarget.select()} placeholder="Paste or type a link" ref={field} type="text" />
        {asked.linkKey && (
          <>
            <a aria-label="Open the link" className={ui.iconBtn} data-tip="Open" href={asked.url} rel="noopener noreferrer" target="_blank">
              <ExternalLink />
            </a>
            <button aria-label="Remove the link" className={ui.iconBtn} data-tip="Remove the link" onClick={() => finish(null)} type="button">
              <Unlink />
            </button>
          </>
        )}
        <button className={`${ui.btn} ${ui.primary}`} type="submit">
          {asked.linkKey ? 'Save' : 'Add link'}
        </button>
      </form>
    </Popover>
  );
}
