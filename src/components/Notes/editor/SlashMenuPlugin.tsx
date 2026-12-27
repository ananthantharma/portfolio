'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- draws only while a “/” is being typed */
import {INSERT_CHECK_LIST_COMMAND, INSERT_ORDERED_LIST_COMMAND, INSERT_UNORDERED_LIST_COMMAND} from '@lexical/list';
import {useLexicalComposerContext} from '@lexical/react/LexicalComposerContext';
import {INSERT_HORIZONTAL_RULE_COMMAND} from '@lexical/react/LexicalHorizontalRuleNode';
import {LexicalTypeaheadMenuPlugin, MenuOption, useBasicTypeaheadTriggerMatch} from '@lexical/react/LexicalTypeaheadMenuPlugin';
import {INSERT_TABLE_COMMAND} from '@lexical/table';
import {$getSelection, $insertNodes, LexicalEditor} from 'lexical';
import {CalendarDays, Heading1, Heading2, Heading3, List, ListOrdered, ListTodo, PenLine, SeparatorHorizontal, SquareCode, Table, TextQuote, Type} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {createPortal} from 'react-dom';

import {$createDrawingNode} from '../DrawingNode';
import {stay} from '../shell/Menu';
import styles from './editor.module.css';
import {$changeBlock, BlockType, today} from './EditorToolbar';

class Choice extends MenuOption {
  constructor(
    readonly label: string,
    readonly hint: string,
    readonly Icon: typeof Type,
    /** Other words that find it */
    readonly words: string,
    readonly run: (editor: LexicalEditor) => void,
  ) {
    super(label);
  }
}
const block = (kind: BlockType) => (editor: LexicalEditor) => editor.update(() => $changeBlock(kind));

const makeChoices = () => [
  new Choice('Text', '', Type, 'paragraph normal plain', block('paragraph')),
  new Choice('Heading 1', '#', Heading1, 'h1 title big', block('h1')),
  new Choice('Heading 2', '##', Heading2, 'h2 subtitle medium', block('h2')),
  new Choice('Heading 3', '###', Heading3, 'h3 small', block('h3')),
  new Choice('Bulleted list', '-', List, 'bullet unordered ul', editor => editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined)),
  new Choice('Numbered list', '1.', ListOrdered, 'ordered ol', editor => editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined)),
  new Choice('Checklist', '', ListTodo, 'todo to-do task check boxes', editor => editor.dispatchCommand(INSERT_CHECK_LIST_COMMAND, undefined)),
  new Choice('Table', '3 × 3', Table, 'grid rows columns', editor => editor.dispatchCommand(INSERT_TABLE_COMMAND, {columns: '3', includeHeaders: {columns: false, rows: true}, rows: '3'})),
  new Choice('Quote', '>', TextQuote, 'blockquote citation', block('quote')),
  new Choice('Code block', '```', SquareCode, 'snippet monospace', block('code')),
  new Choice('Divider line', '---', SeparatorHorizontal, 'hr rule separator', editor => editor.dispatchCommand(INSERT_HORIZONTAL_RULE_COMMAND, undefined)),
  new Choice('Today’s date', new Date().toLocaleDateString(undefined, {day: 'numeric', month: 'short'}), CalendarDays, 'today now date', editor => editor.update(() => $getSelection()?.insertText(today()))),
  new Choice('Drawing', '', PenLine, 'sketch canvas draw', editor => editor.update(() => $insertNodes([$createDrawingNode()]))),
];

/** Type “/” to put in headings, lists, tables and more without leaving the keyboard. */
export default function SlashMenuPlugin() {
  const [editor] = useLexicalComposerContext();
  const [query, setQuery] = useState<string | null>(null);
  const trigger = useBasicTypeaheadTriggerMatch('/', {minLength: 0});
  const isOpen = query !== null;
  const all = useMemo(() => (isOpen ? makeChoices() : []), [isOpen]);
  const options = useMemo(() => {
    const wanted = (query || '').toLowerCase();
    return all.filter(choice => `${choice.label} ${choice.words}`.toLowerCase().includes(wanted));
  }, [all, query]);

  return (
    <LexicalTypeaheadMenuPlugin<Choice>
      menuRenderFn={(anchor, {selectedIndex, selectOptionAndCleanUp, setHighlightedIndex}) =>
        anchor.current && options.length
          ? createPortal(
              <div aria-label="Insert" className={styles.slash} onMouseDown={stay} role="listbox">
                {options.map((choice, i) => (
                  <div
                    aria-selected={selectedIndex === i}
                    id={`typeahead-item-${i}`}
                    key={choice.key}
                    onClick={() => selectOptionAndCleanUp(choice)}
                    onMouseMove={() => setHighlightedIndex(i)}
                    ref={el => choice.setRefElement(el)}
                    role="option"
                    tabIndex={-1}>
                    <choice.Icon />
                    {choice.label}
                    {choice.hint && <small>{choice.hint}</small>}
                  </div>
                ))}
              </div>,
              anchor.current,
            )
          : null
      }
      onQueryChange={setQuery}
      onSelectOption={(choice, textNode, close) => {
        editor.update(() => textNode?.remove());
        choice.run(editor);
        close();
      }}
      options={options}
      triggerFn={trigger}
    />
  );
}
