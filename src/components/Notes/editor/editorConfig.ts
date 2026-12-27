import {CodeHighlightNode, CodeNode} from '@lexical/code';
import {AutoLinkNode, LinkNode} from '@lexical/link';
import {ListItemNode, ListNode} from '@lexical/list';
import {createLinkMatcherWithRegExp} from '@lexical/react/LexicalAutoLinkPlugin';
import type {InitialConfigType} from '@lexical/react/LexicalComposer';
import {HorizontalRuleNode} from '@lexical/react/LexicalHorizontalRuleNode';
import {HeadingNode, QuoteNode} from '@lexical/rich-text';
import {TableCellNode, TableNode, TableRowNode} from '@lexical/table';

import {DrawingNode} from '../DrawingNode';
import {ImageNode} from '../ImageNode';
import {buildStyleImportMap} from './styleImport';

const URL_REGEX =
  /(https?:\/\/(?:www\.|(?!www))[a-zA-Z0-9][a-zA-Z0-9-]+[a-zA-Z0-9]\.[^\s]{2,}|www\.[a-zA-Z0-9][a-zA-Z0-9-]+[a-zA-Z0-9]\.[^\s]{2,}|https?:\/\/(?:www\.|(?!www))[a-zA-Z0-9]+\.[^\s]{2,}|www\.[a-zA-Z0-9]+\.[^\s]{2,})/;
const EMAIL_REGEX =
  /(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))/;

/** Addresses that turn into links while typing */
export const LINK_MATCHERS = [
  createLinkMatcherWithRegExp(URL_REGEX, text => (text.startsWith('http') ? text : `https://${text}`)),
  createLinkMatcherWithRegExp(EMAIL_REGEX, text => `mailto:${text}`),
];

/** What people type as an address, as a working link. */
export const asLink = (text: string) => (/^(https?:|mailto:|tel:)/i.test(text) ? text : /^[^\s@/]+@[^\s@]+\.[^\s@]+$/.test(text) ? `mailto:${text}` : `https://${text}`);

/** The size of ordinary text; see .lex-content in src/globalStyles.scss */
export const TEXT_SIZE = 16;
export const BLOCK_SIZES: Record<string, number> = {h1: 26, h2: 20, h3: 17, code: 14};

/** One configuration for every editor on the site, made once. */
export const EDITOR_CONFIG: InitialConfigType = {
  namespace: 'NotesEditor',
  nodes: [
    HeadingNode,
    QuoteNode,
    ListItemNode,
    ListNode,
    LinkNode,
    AutoLinkNode,
    ImageNode,
    DrawingNode,
    TableNode,
    TableCellNode,
    TableRowNode,
    CodeNode,
    CodeHighlightNode,
    HorizontalRuleNode,
  ],
  // Keep colours, highlights, fonts and sizes when a saved note is opened again
  html: {import: buildStyleImportMap()},
  // These names are saved with the note (styles: src/globalStyles.scss), so none may change with a build
  theme: {
    paragraph: 'lex-p',
    heading: {h1: 'lex-h1', h2: 'lex-h2', h3: 'lex-h3'},
    quote: 'lex-quote',
    code: 'lex-code-block',
    hr: 'lex-hr',
    hrSelected: 'selected',
    list: {
      ul: 'lex-ul',
      ol: 'lex-ol',
      listitem: 'lex-li',
      listitemChecked: 'lex-check lex-check-on',
      listitemUnchecked: 'lex-check',
      checklist: 'lex-checklist',
      nested: {listitem: 'lex-nested-item'},
    },
    text: {
      bold: 'lex-b',
      italic: 'lex-i',
      underline: 'lex-u',
      strikethrough: 'lex-s',
      underlineStrikethrough: 'lex-us',
      code: 'lex-inline-code',
      superscript: 'lex-sup',
      subscript: 'lex-sub',
    },
    link: 'lexical-link',
    table: 'lexical-table',
    tableRow: 'lexical-table-row',
    tableCell: 'lexical-table-cell',
    tableCellHeader: 'lexical-table-cell lexical-table-cell-header',
    tableCellSelected: 'lexical-table-cell-selected',
    tableSelection: 'lexical-table-selection',
  },
  onError(error) {
    console.error('Lexical Error:', error);
  },
};
