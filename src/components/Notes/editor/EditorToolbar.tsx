'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one toolbar per editor; it redraws only when what it shows changes */
import {$createCodeNode, $isCodeNode} from '@lexical/code';
import {$isLinkNode} from '@lexical/link';
import {$isListNode, INSERT_CHECK_LIST_COMMAND, INSERT_ORDERED_LIST_COMMAND, INSERT_UNORDERED_LIST_COMMAND, ListNode, REMOVE_LIST_COMMAND} from '@lexical/list';
import {$convertToMarkdownString, TRANSFORMERS} from '@lexical/markdown';
import {useLexicalComposerContext} from '@lexical/react/LexicalComposerContext';
import {INSERT_HORIZONTAL_RULE_COMMAND} from '@lexical/react/LexicalHorizontalRuleNode';
import {$createHeadingNode, $createQuoteNode, $isHeadingNode, $isQuoteNode} from '@lexical/rich-text';
import {$getSelectionStyleValueForProperty, $patchStyleText, $setBlocksType} from '@lexical/selection';
import {INSERT_TABLE_COMMAND} from '@lexical/table';
import {$findMatchingParent, $getNearestNodeOfType, mergeRegister} from '@lexical/utils';
import {
  $createParagraphNode,
  $getSelection,
  $insertNodes,
  $isElementNode,
  $isRangeSelection,
  $isRootOrShadowRoot,
  $isTextNode,
  CAN_REDO_COMMAND,
  CAN_UNDO_COMMAND,
  COMMAND_PRIORITY_CRITICAL,
  COMMAND_PRIORITY_HIGH,
  ElementFormatType,
  FORMAT_ELEMENT_COMMAND,
  FORMAT_TEXT_COMMAND,
  INDENT_CONTENT_COMMAND,
  KEY_DOWN_COMMAND,
  LexicalEditor,
  OUTDENT_CONTENT_COMMAND,
  REDO_COMMAND,
  SELECTION_CHANGE_COMMAND,
  TextFormatType,
  UNDO_COMMAND,
} from 'lexical';
import {
  ALargeSmall,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  CalendarDays,
  ChevronDown,
  Code,
  Copy,
  FileText,
  Highlighter,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  ListTodo,
  LucideIcon,
  Paperclip,
  PenLine,
  Plus,
  Printer,
  Redo2,
  Search,
  SeparatorHorizontal,
  Smile,
  SquareCode,
  StretchHorizontal,
  Strikethrough,
  Subscript,
  Superscript,
  Table,
  TextQuote,
  Underline,
  Undo2,
} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';

import {$createDrawingNode} from '../DrawingNode';
import {notify} from '../shell/feedback';
import {modKey} from '../shell/keys';
import lazyPart from '../shell/lazyPart';
import {Menu, MenuEntry, Popover, stay} from '../shell/Menu';
import styles from './editor.module.css';
import {BLOCK_SIZES, TEXT_SIZE} from './editorConfig';
import {downloadWord, printNote} from './exportNote';
import {EDIT_LINK} from './LinkBox';
import {insertPictures} from './pictures';

const EmojiPicker = lazyPart(
  () => import('./EmojiPicker'),
  () => <p>Loading…</p>,
);

export type BlockType = 'paragraph' | 'h1' | 'h2' | 'h3' | 'quote' | 'code' | 'bullet' | 'number' | 'check';
export type TextWidth = 'column' | 'full' | 'page';

const BLOCKS: Array<{hint?: string; label: string; look?: React.CSSProperties; value: BlockType}> = [
  {value: 'paragraph', label: 'Text', hint: 'Alt 0'},
  {value: 'h1', label: 'Heading 1', hint: 'Alt 1', look: {fontSize: 19, fontWeight: 650, letterSpacing: '-0.02em'}},
  {value: 'h2', label: 'Heading 2', hint: 'Alt 2', look: {fontSize: 16.5, fontWeight: 640, letterSpacing: '-0.01em'}},
  {value: 'h3', label: 'Heading 3', hint: 'Alt 3', look: {fontSize: 14.5, fontWeight: 640}},
  {value: 'quote', label: 'Quote'},
  {value: 'code', label: 'Code block', look: {fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 12.5}},
];
const LISTS: Record<string, string> = {bullet: 'Bulleted list', check: 'Checklist', number: 'Numbered list'};
const FONTS = [
  {label: 'Default', value: ''},
  {label: 'Arial', value: 'Arial, Helvetica, sans-serif'},
  {label: 'Calibri', value: 'Calibri, Carlito, sans-serif'},
  {label: 'Georgia', value: 'Georgia, serif'},
  {label: 'Times New Roman', value: '"Times New Roman", Times, serif'},
  {label: 'Verdana', value: 'Verdana, Geneva, sans-serif'},
  {label: 'Courier New', value: '"Courier New", Courier, monospace'},
];
const SIZES = [10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60];
const COLORS = [
  ['Black', '#0f172a'],
  ['Grey', '#475569'],
  ['Light grey', '#94a3b8'],
  ['Red', '#dc2626'],
  ['Orange', '#ea580c'],
  ['Gold', '#ca8a04'],
  ['Green', '#16a34a'],
  ['Teal', '#0d9488'],
  ['Blue', '#2563eb'],
  ['Indigo', '#4f46e5'],
  ['Purple', '#9333ea'],
  ['Pink', '#db2777'],
];
const HIGHLIGHTS = [
  ['Yellow', '#fef08a'],
  ['Amber', '#fde68a'],
  ['Orange', '#fed7aa'],
  ['Red', '#fecaca'],
  ['Pink', '#fbcfe8'],
  ['Purple', '#e9d5ff'],
  ['Indigo', '#c7d2fe'],
  ['Blue', '#bfdbfe'],
  ['Cyan', '#a5f3fc'],
  ['Green', '#bbf7d0'],
  ['Lime', '#d9f99d'],
  ['Grey', '#e2e8f0'],
];
const ALIGNMENTS = [
  {value: 'left', label: 'Left', Icon: AlignLeft},
  {value: 'center', label: 'Center', Icon: AlignCenter},
  {value: 'right', label: 'Right', Icon: AlignRight},
  {value: 'justify', label: 'Justify', Icon: AlignJustify},
] as const;

export const today = () => new Date().toLocaleDateString(undefined, {weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'});

/** Turns the chosen lines into another kind (a heading, a quote…). */
export function $changeBlock(kind: BlockType) {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return;
  $setBlocksType(selection, () =>
    kind === 'quote' ? $createQuoteNode() : kind === 'code' ? $createCodeNode() : kind === 'h1' || kind === 'h2' || kind === 'h3' ? $createHeadingNode(kind) : $createParagraphNode(),
  );
}
export function $clearFormatting() {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return;
  selection.extract().forEach(node => {
    if (!$isTextNode(node)) return;
    node.setFormat(0);
    node.setStyle('');
  });
}

// ─── What the toolbar shows ──────────────────────────────────────────────────

const START = {
  align: 'left' as ElementFormatType,
  background: '',
  block: 'paragraph' as BlockType,
  bold: false,
  code: false,
  color: '',
  font: '',
  italic: false,
  link: false,
  size: TEXT_SIZE,
  strikethrough: false,
  subscript: false,
  superscript: false,
  underline: false,
};
type Look = typeof START;

function $lookAt(): Look | null {
  const selection = $getSelection();
  if (!$isRangeSelection(selection)) return null;
  const anchor = selection.anchor.getNode();
  const element =
    anchor.getKey() === 'root'
      ? anchor
      : $findMatchingParent(anchor, node => {
          const parent = node.getParent();
          return parent !== null && $isRootOrShadowRoot(parent);
        }) || anchor.getTopLevelElementOrThrow();
  let block: BlockType = 'paragraph';
  if ($isListNode(element)) {
    const type = ($getNearestNodeOfType(anchor, ListNode) || element).getListType();
    block = type === 'number' || type === 'check' ? type : 'bullet';
  } else if ($isHeadingNode(element)) block = element.getTag() as BlockType;
  else if ($isQuoteNode(element)) block = 'quote';
  else if ($isCodeNode(element)) block = 'code';
  const has = (format: TextFormatType) => selection.hasFormat(format);
  return {
    align: ($isElementNode(element) ? element.getFormatType() : '') || 'left',
    background: $getSelectionStyleValueForProperty(selection, 'background-color', ''),
    block,
    bold: has('bold'),
    code: has('code'),
    color: $getSelectionStyleValueForProperty(selection, 'color', ''),
    font: $getSelectionStyleValueForProperty(selection, 'font-family', ''),
    italic: has('italic'),
    link: !!$findMatchingParent(anchor, $isLinkNode),
    size: parseInt($getSelectionStyleValueForProperty(selection, 'font-size', ''), 10) || BLOCK_SIZES[block] || TEXT_SIZE,
    strikethrough: has('strikethrough'),
    subscript: has('subscript'),
    superscript: has('superscript'),
    underline: has('underline'),
  };
}

/** What the cursor stands in. Typing on in the same kind of text changes nothing here. */
function useLook(editor: LexicalEditor) {
  const [look, setLook] = useState(START);
  useEffect(() => {
    const update = () => {
      const next = editor.getEditorState().read($lookAt);
      if (next) setLook(prev => ((Object.keys(next) as Array<keyof Look>).every(key => prev[key] === next[key]) ? prev : next));
    };
    return mergeRegister(
      editor.registerUpdateListener(update),
      editor.registerCommand(
        SELECTION_CHANGE_COMMAND,
        () => {
          const next = $lookAt();
          if (next) setLook(prev => ((Object.keys(next) as Array<keyof Look>).every(key => prev[key] === next[key]) ? prev : next));
          return false;
        },
        COMMAND_PRIORITY_CRITICAL,
      ),
    );
  }, [editor]);
  return look;
}

function useHistoryState(editor: LexicalEditor) {
  const [can, setCan] = useState({redo: false, undo: false});
  useEffect(
    () =>
      mergeRegister(
        editor.registerCommand(CAN_UNDO_COMMAND, undo => (setCan(prev => (prev.undo === undo ? prev : {...prev, undo})), false), COMMAND_PRIORITY_CRITICAL),
        editor.registerCommand(CAN_REDO_COMMAND, redo => (setCan(prev => (prev.redo === redo ? prev : {...prev, redo})), false), COMMAND_PRIORITY_CRITICAL),
      ),
    [editor],
  );
  return can;
}

// ─── Building blocks ─────────────────────────────────────────────────────────

type ToolProps = {
  Icon?: LucideIcon;
  active?: boolean;
  children?: React.ReactNode;
  className?: string;
  disabled?: boolean;
  isOpen?: boolean;
  keys?: string;
  label: string;
  onPress: (event: React.MouseEvent<HTMLButtonElement>) => void;
};
const Tool = ({Icon, active, children, className = '', disabled, isOpen, keys, label, onPress}: ToolProps) => (
  <button
    aria-expanded={isOpen}
    aria-haspopup={isOpen === undefined ? undefined : 'true'}
    aria-label={label}
    aria-pressed={active}
    className={`${styles.tool} ${className}`}
    data-tip={isOpen ? undefined : label}
    data-tip-keys={keys}
    disabled={disabled}
    onClick={onPress}
    onMouseDown={stay}
    tabIndex={-1}
    type="button">
    {Icon && <Icon strokeWidth={1.9} />}
    {children}
    {isOpen !== undefined && <ChevronDown className={styles.caret} />}
  </button>
);
const Divider = ({className = ''}: {className?: string}) => <span className={`${styles.divider} ${className}`} />;

/** Arrow keys inside a panel of buttons; a grid moves up and down by whole rows. */
function movePanelFocus(event: React.KeyboardEvent<HTMLElement>) {
  const grid = (event.target as HTMLElement).closest<HTMLElement>('[data-columns]');
  const columns = Number(grid?.dataset.columns) || 1;
  const step = {ArrowDown: columns, ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns}[event.key];
  if (!step || (event.target as HTMLElement).tagName === 'INPUT') return;
  const all = Array.from((grid || event.currentTarget).querySelectorAll<HTMLElement>('button:not(:disabled)'));
  const next = all[all.indexOf(event.target as HTMLElement) + step];
  if (!next) return;
  event.preventDefault();
  next.focus();
}

type Open = 'align' | 'color' | 'emoji' | 'font' | 'highlight' | 'insert' | 'size' | 'style' | 'table' | 'text' | 'view';

export interface EditorToolbarProps {
  /** Pages with a place for files offer it here as well */
  onAttach?: () => void;
  onFind: () => void;
  onWidth: (width: TextWidth) => void;
  getHtml: () => string;
  isFinding: boolean;
  title?: string;
  width: TextWidth;
}

/**
 * The one row of tools above the text. Buttons leave the row as it gets narrower, but everything
 * stays reachable: “Aa” has all text options and “+” everything that can be put in. On a phone
 * the row scrolls sideways.
 */
const EditorToolbar = React.memo(function EditorToolbar({getHtml, isFinding, onAttach, onFind, onWidth, title = '', width}: EditorToolbarProps) {
  const [editor] = useLexicalComposerContext();
  const look = useLook(editor);
  const can = useHistoryState(editor);
  const [open, setOpen] = useState<{anchor: HTMLElement; byKeyboard: boolean; id: Open} | null>(null);
  const [grid, setGrid] = useState({columns: 3, rows: 3});
  const pictures = useRef<HTMLInputElement>(null);
  const now = useRef(look);
  now.current = look;
  const opened = useRef(open);
  opened.current = open;

  const close = useCallback(() => setOpen(null), []);
  const show = (id: Open) => (event: React.MouseEvent<HTMLButtonElement>) => {
    const anchor = event.currentTarget;
    const byKeyboard = event.detail === 0;
    setOpen(prev => (prev?.id === id ? null : {anchor, byKeyboard, id}));
  };
  /** Does something to the text and gives it the keyboard; without a cursor it goes at the end. */
  const act = useCallback(
    (run: () => void) => {
      if (!editor.getEditorState().read($getSelection)) editor.focus();
      run();
      if (opened.current?.byKeyboard) editor.focus();
      setOpen(null);
    },
    [editor],
  );
  const format = useCallback((kind: TextFormatType) => act(() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, kind)), [act, editor]);
  const setBlock = useCallback(
    (kind: BlockType) =>
      act(() => {
        if (kind !== 'bullet' && kind !== 'number' && kind !== 'check') return editor.update(() => $changeBlock(kind));
        if (now.current.block === kind) editor.dispatchCommand(REMOVE_LIST_COMMAND, undefined);
        else editor.dispatchCommand(kind === 'bullet' ? INSERT_UNORDERED_LIST_COMMAND : kind === 'number' ? INSERT_ORDERED_LIST_COMMAND : INSERT_CHECK_LIST_COMMAND, undefined);
      }),
    [act, editor],
  );
  const paint = (style: Record<string, string | null>, isDone = true) => {
    const run = () =>
      editor.update(() => {
        const selection = $getSelection();
        if ($isRangeSelection(selection)) $patchStyleText(selection, style);
      });
    if (isDone) act(run);
    else run();
  };
  const setSize = (size: number) => paint({'font-size': size === (BLOCK_SIZES[look.block] || TEXT_SIZE) ? null : `${size}px`}, false);
  const nextSize = (direction: 1 | -1) => (direction > 0 ? SIZES.find(size => size > look.size) : [...SIZES].reverse().find(size => size < look.size)) || look.size;

  useEffect(
    () =>
      editor.registerCommand(
        KEY_DOWN_COMMAND,
        (event: KeyboardEvent) => {
          if (!event.ctrlKey && !event.metaKey) return false;
          const key = event.key.toLowerCase();
          const {code, shiftKey} = event;
          // AltGr counts as Ctrl+Alt on Windows, and types characters such as @
          if (event.getModifierState('AltGraph')) return false;
          const {altKey} = event;
          const run =
            key === 'k' && !altKey && !shiftKey
              ? () => editor.dispatchCommand(EDIT_LINK, undefined)
              : (key === 'f' || key === 'h') && !altKey && !shiftKey
                ? onFind
                : altKey && /^Digit[0-3]$/.test(code)
                  ? () => setBlock(code === 'Digit0' ? 'paragraph' : (`h${code[5]}` as BlockType))
                  : shiftKey && code === 'Digit7'
                    ? () => setBlock('number')
                    : shiftKey && code === 'Digit8'
                      ? () => setBlock('bullet')
                      : shiftKey && code === 'Digit9'
                        ? () => setBlock('check')
                        : shiftKey && key === 'x'
                          ? () => format('strikethrough')
                          : key === '.' || key === ','
                            ? () => format(key === '.' ? 'superscript' : 'subscript')
                            : shiftKey && code === 'Backslash'
                              ? () => editor.update($clearFormatting)
                              : null;
          if (!run) return false;
          event.preventDefault();
          run();
          return true;
        },
        COMMAND_PRIORITY_HIGH,
      ),
    [editor, format, onFind, setBlock],
  );

  const copyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(editor.getEditorState().read(() => $convertToMarkdownString(TRANSFORMERS)));
      notify('Copied as Markdown');
    } catch {
      notify('Could not copy.', {tone: 'error'});
    }
  };
  const insertTable = (rows: number, columns: number) =>
    act(() => editor.dispatchCommand(INSERT_TABLE_COMMAND, {columns: String(columns), includeHeaders: {columns: false, rows: true}, rows: String(rows)}));
  const pickPictures = () => {
    close();
    pictures.current?.click();
  };

  const block = BLOCKS.find(item => item.value === look.block);
  const font = FONTS.find(item => item.value && look.font.toLowerCase().startsWith(item.value.split(',')[0].replace(/"/g, '').toLowerCase())) || FONTS.find(item => item.value === look.font) || FONTS[0];
  const AlignIcon = ALIGNMENTS.find(item => item.value === look.align)?.Icon || AlignLeft;
  const entries: Partial<Record<Open, MenuEntry[]>> = {
    align: [
      ...ALIGNMENTS.map(({Icon, label, value}) => ({checked: look.align === value, Icon, label, onSelect: () => act(() => editor.dispatchCommand(FORMAT_ELEMENT_COMMAND, value))})),
      {kind: 'separator'},
      {hint: 'Tab', Icon: IndentIncrease, label: 'More indent', onSelect: () => act(() => editor.dispatchCommand(INDENT_CONTENT_COMMAND, undefined))},
      {hint: 'Shift Tab', Icon: IndentDecrease, label: 'Less indent', onSelect: () => act(() => editor.dispatchCommand(OUTDENT_CONTENT_COMMAND, undefined))},
    ],
    font: FONTS.map(({label, value}) => ({checked: font.label === label, label, look: {fontFamily: value || undefined}, onSelect: () => paint({'font-family': value || null})})),
    insert: [
      {Icon: ImagePlus, label: 'Picture', onSelect: pickPictures},
      {Icon: Table, label: 'Table', onSelect: () => insertTable(3, 3)},
      {Icon: Smile, label: 'Emoji', onSelect: () => open && setOpen({...open, id: 'emoji'})},
      {Icon: PenLine, label: 'Drawing', onSelect: () => act(() => editor.update(() => $insertNodes([$createDrawingNode()])))},
      !!onAttach && {Icon: Paperclip, label: 'Attach a file', onSelect: onAttach},
      {kind: 'separator'},
      {Icon: SeparatorHorizontal, label: 'Divider line', onSelect: () => act(() => editor.dispatchCommand(INSERT_HORIZONTAL_RULE_COMMAND, undefined))},
      {Icon: CalendarDays, label: 'Today’s date', onSelect: () => act(() => editor.update(() => $getSelection()?.insertText(today())))},
      {Icon: TextQuote, label: 'Quote', onSelect: () => setBlock('quote')},
      {Icon: SquareCode, label: 'Code block', onSelect: () => setBlock('code')},
      {kind: 'heading', label: 'Or type “/” in the text'},
    ],
    size: SIZES.map(size => ({checked: look.size === size, label: String(size), onSelect: () => act(() => setSize(size))})),
    style: BLOCKS.map(({hint, label, look: labelLook, value}) => ({checked: look.block === value, hint: hint && modKey(hint), label, look: labelLook, onSelect: () => setBlock(value)})),
    view: [
      {kind: 'heading', label: 'Text width'},
      {checked: width === 'column', Icon: AlignJustify, label: 'Column, easy to read', onSelect: () => onWidth('column')},
      {checked: width === 'full', Icon: StretchHorizontal, label: 'Full width', onSelect: () => onWidth('full')},
      {checked: width === 'page', Icon: FileText, label: 'Page, like in Word', onSelect: () => onWidth('page')},
      {kind: 'separator'},
      {Icon: FileText, label: 'Download for Word', onSelect: () => downloadWord(title, getHtml())},
      {Icon: Printer, label: 'Print or save as PDF', onSelect: () => void printNote(title, getHtml())},
      {Icon: Copy, label: 'Copy as Markdown', onSelect: () => void copyMarkdown()},
    ],
  };
  const labels: Record<Open, string> = {align: 'Alignment', color: 'Text colour', emoji: 'Emoji', font: 'Font', highlight: 'Highlight', insert: 'Insert', size: 'Text size', style: 'Paragraph style', table: 'Table size', text: 'Text options', view: 'View and export'};
  const isOpen = (id: Open) => open?.id === id;
  const swatches = (colors: string[][], current: string, pick: (value: string) => void) => (
    <div className={styles.swatches} data-columns="6">
      {colors.map(([name, value]) => (
        <button aria-label={name} aria-pressed={current.toLowerCase() === value} data-tip={name} key={value} onClick={() => pick(value)} style={{background: value}} type="button" />
      ))}
    </div>
  );
  const toggles: Array<[TextFormatType, string, React.ComponentType, string?]> = [
    ['strikethrough', 'Strikethrough', Strikethrough, 'Shift X'],
    ['superscript', 'Superscript', Superscript, '.'],
    ['subscript', 'Subscript', Subscript, ','],
    ['code', 'Code', Code],
  ];

  return (
    <div className={styles.toolbarBox}>
      <div
        aria-label="Formatting"
        className={styles.toolbar}
        onFocus={event => {
          // One stop for the Tab key: the button used last
          event.currentTarget.querySelectorAll<HTMLElement>('button[tabindex="0"]').forEach(button => (button.tabIndex = -1));
          event.target.tabIndex = 0;
        }}
        onKeyDown={event => {
          if (event.key === 'Escape' && !open) editor.focus();
          const step = {ArrowLeft: -1, ArrowRight: 1}[event.key];
          if (!step || open) return;
          const all = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled)')).filter(button => button.offsetParent);
          event.preventDefault();
          all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus();
        }}
        ref={startRoving}
        role="toolbar">
        <Tool Icon={Undo2} disabled={!can.undo} keys={modKey('Z')} label="Undo" onPress={() => editor.dispatchCommand(UNDO_COMMAND, undefined)} />
        <Tool Icon={Redo2} disabled={!can.redo} keys={modKey('Y')} label="Redo" onPress={() => editor.dispatchCommand(REDO_COMMAND, undefined)} />
        <Divider />
        <Tool className={styles.styleTool} isOpen={isOpen('style')} label="Paragraph style" onPress={show('style')}>
          <span>{block?.label || LISTS[look.block]}</span>
        </Tool>
        <Tool className={`${styles.fontTool} ${styles.roomy}`} isOpen={isOpen('font')} label="Font" onPress={show('font')}>
          <span>{font.label}</span>
        </Tool>
        <Tool className={styles.roomy} isOpen={isOpen('size')} label="Text size" onPress={show('size')}>
          <span className={styles.size}>{look.size}</span>
        </Tool>
        <Tool Icon={ALargeSmall} isOpen={isOpen('text')} label="Text options" onPress={show('text')} />
        <Divider />
        <Tool Icon={Bold} active={look.bold} keys={modKey('B')} label="Bold" onPress={() => format('bold')} />
        <Tool Icon={Italic} active={look.italic} keys={modKey('I')} label="Italic" onPress={() => format('italic')} />
        <Tool Icon={Underline} active={look.underline} keys={modKey('U')} label="Underline" onPress={() => format('underline')} />
        <Tool Icon={Strikethrough} active={look.strikethrough} className={styles.extra} keys={modKey('Shift X')} label="Strikethrough" onPress={() => format('strikethrough')} />
        <Tool className={styles.ink} isOpen={isOpen('color')} label="Text colour" onPress={show('color')}>
          <Baseline strokeWidth={1.9} />
          <i style={{background: look.color || 'var(--n-ink)'}} />
        </Tool>
        <Tool className={styles.ink} isOpen={isOpen('highlight')} label="Highlight" onPress={show('highlight')}>
          <Highlighter strokeWidth={1.9} />
          <i style={{background: look.background || '#fde68a'}} />
        </Tool>
        <Divider />
        <Tool Icon={List} active={look.block === 'bullet'} keys={modKey('Shift 8')} label="Bulleted list" onPress={() => setBlock('bullet')} />
        <Tool Icon={ListOrdered} active={look.block === 'number'} keys={modKey('Shift 7')} label="Numbered list" onPress={() => setBlock('number')} />
        <Tool Icon={ListTodo} active={look.block === 'check'} keys={modKey('Shift 9')} label="Checklist" onPress={() => setBlock('check')} />
        <Tool Icon={AlignIcon} isOpen={isOpen('align')} label="Alignment and indent" onPress={show('align')} />
        <Divider />
        <Tool Icon={LinkIcon} active={look.link} keys={modKey('K')} label="Link" onPress={() => act(() => editor.dispatchCommand(EDIT_LINK, undefined))} />
        <Tool Icon={ImagePlus} className={styles.more} label="Picture" onPress={pickPictures} />
        <Tool Icon={Table} className={styles.more} isOpen={isOpen('table')} label="Table" onPress={show('table')} />
        <Tool Icon={Smile} className={styles.extra} isOpen={isOpen('emoji')} label="Emoji" onPress={show('emoji')} />
        <Tool Icon={Plus} isOpen={isOpen('insert')} label="Insert" onPress={show('insert')} />
        <span className={styles.gap} />
        <Tool Icon={Search} active={isFinding} keys={modKey('F')} label="Find and replace" onPress={onFind} />
        <Tool Icon={FileText} isOpen={isOpen('view')} label="View and export" onPress={show('view')} />
      </div>

      <input
        accept="image/*"
        aria-label="Choose pictures"
        hidden
        multiple
        onChange={event => {
          const files = Array.from(event.target.files || []);
          event.target.value = '';
          void insertPictures(editor, files);
        }}
        ref={pictures}
        type="file"
      />

      {open && entries[open.id] && (
        <Menu
          align={open.id === 'view' ? 'end' : 'start'}
          anchor={open.anchor}
          entries={entries[open.id] || []}
          focusFirst={open.byKeyboard}
          isQuiet
          key={open.id}
          label={labels[open.id]}
          onClose={close}
          width={open.id === 'size' ? 84 : open.id === 'font' ? 190 : 230}
        />
      )}
      {open && !entries[open.id] && (
        <Popover anchor={open.anchor} key={open.id} label={labels[open.id]} onClose={close} sheet={false}>
          <div className={styles.panel} data-panel={open.id} onKeyDown={movePanelFocus} onMouseDown={stay}>
            {open.id === 'color' && (
              <>
                {swatches(COLORS, look.color, value => paint({color: value}))}
                <footer>
                  <label>
                    <input onChange={event => paint({color: event.target.value}, false)} type="color" value={/^#[0-9a-f]{6}$/i.test(look.color) ? look.color : '#17201a'} />
                    Another colour
                  </label>
                  <button onClick={() => paint({color: null})} type="button">
                    Reset
                  </button>
                </footer>
              </>
            )}
            {open.id === 'highlight' && (
              <>
                {swatches(HIGHLIGHTS, look.background, value => paint({'background-color': value}))}
                <footer>
                  <button onClick={() => paint({'background-color': null})} type="button">
                    No highlight
                  </button>
                </footer>
              </>
            )}
            {open.id === 'table' && (
              <>
                <div className={styles.tableSize} data-columns="8" onMouseLeave={() => setGrid({columns: 3, rows: 3})}>
                  {Array.from({length: 64}, (_, i) => {
                    const rows = Math.floor(i / 8) + 1;
                    const columns = (i % 8) + 1;
                    return (
                      <button
                        aria-label={`${rows} rows, ${columns} columns`}
                        data-on={rows <= grid.rows && columns <= grid.columns}
                        key={i}
                        onClick={() => insertTable(rows, columns)}
                        onFocus={() => setGrid({columns, rows})}
                        onMouseEnter={() => setGrid({columns, rows})}
                        type="button"
                      />
                    );
                  })}
                </div>
                <p>
                  {grid.rows} {grid.rows === 1 ? 'row' : 'rows'}, {grid.columns} {grid.columns === 1 ? 'column' : 'columns'}
                </p>
              </>
            )}
            {open.id === 'emoji' && <EmojiPicker onPick={emoji => act(() => editor.update(() => $getSelection()?.insertText(emoji)))} />}
            {open.id === 'text' && (
              <>
                <div className={styles.sizes}>
                  <span>Size</span>
                  <button aria-label="Smaller" onClick={() => setSize(nextSize(-1))} type="button">
                    −
                  </button>
                  <output>{look.size}</output>
                  <button aria-label="Bigger" onClick={() => setSize(nextSize(1))} type="button">
                    +
                  </button>
                </div>
                <div className={styles.toggles}>
                  {toggles.map(([kind, label, Icon, keys]) => (
                    <button aria-label={label} aria-pressed={!!look[kind as keyof Look]} data-tip={label} data-tip-keys={keys && modKey(keys)} key={kind} onClick={() => format(kind)} type="button">
                      <Icon />
                    </button>
                  ))}
                </div>
                <div className={styles.fonts}>
                  {FONTS.map(({label, value}) => (
                    <button aria-pressed={font.label === label} key={label} onClick={() => paint({'font-family': value || null})} style={{fontFamily: value || undefined}} type="button">
                      {label}
                    </button>
                  ))}
                </div>
                <footer>
                  <button onClick={() => act(() => editor.update($clearFormatting))} type="button">
                    Clear formatting
                  </button>
                  <small>{modKey('Shift \\')}</small>
                </footer>
              </>
            )}
          </div>
        </Popover>
      )}
    </div>
  );
});

/** Tab reaches the toolbar at its first button. */
const startRoving = (bar: HTMLDivElement | null) => {
  const first = bar?.querySelector<HTMLElement>('button:not(:disabled)');
  if (first && !bar?.querySelector('button[tabindex="0"]')) first.tabIndex = 0;
};

export default EditorToolbar;
