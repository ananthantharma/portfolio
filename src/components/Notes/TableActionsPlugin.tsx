'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- shown only while the cursor is in a table */
import {useLexicalComposerContext} from '@lexical/react/LexicalComposerContext';
import {
  $deleteTableColumnAtSelection,
  $deleteTableRowAtSelection,
  $getTableNodeFromLexicalNodeOrThrow,
  $insertTableColumnAtSelection,
  $insertTableRowAtSelection,
  $isTableCellNode,
  $isTableNode,
  $isTableRowNode,
  $isTableSelection,
  TableCellNode,
} from '@lexical/table';
import {$findMatchingParent} from '@lexical/utils';
import {$createParagraphNode, $getNearestNodeFromDOMNode, $getNodeByKey, $getSelection, $isRangeSelection, LexicalEditor} from 'lexical';
import {ArrowDownToLine, ArrowLeftToLine, ArrowRightToLine, ArrowUpToLine, Copy, LucideIcon, Minus, Trash2} from 'lucide-react';
import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

import styles from './editor/editor.module.css';
import {notify} from './shell/feedback';
import {stay} from './shell/Menu';

const MIN_WIDTH = 60;
/** How close to a cell's right edge a drag changes the column's width */
const EDGE = 6;

/** Drag the right edge of a cell to make its column wider or narrower. */
function useColumnWidths(editor: LexicalEditor) {
  useEffect(
    () =>
      editor.registerRootListener((root, before) => {
        before?.removeEventListener('pointermove', onHover);
        before?.removeEventListener('pointerdown', onDown);
        root?.addEventListener('pointermove', onHover);
        root?.addEventListener('pointerdown', onDown);
      }),
    // The handlers below only use the editor
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editor],
  );

  const edgeCell = (event: PointerEvent) => {
    const cell = event.target instanceof Element ? event.target.closest<HTMLTableCellElement>('td, th') : null;
    return cell && Math.abs(event.clientX - cell.getBoundingClientRect().right) <= EDGE ? cell : null;
  };
  const onHover = (event: PointerEvent) => {
    const root = event.currentTarget as HTMLElement;
    const cursor = event.pointerType === 'mouse' && !event.buttons && edgeCell(event) ? 'col-resize' : '';
    if (!event.buttons && root.style.cursor !== cursor) root.style.cursor = cursor;
  };
  const onDown = (event: PointerEvent) => {
    const cell = event.pointerType === 'mouse' && event.button === 0 ? edgeCell(event) : null;
    const table = cell?.closest('table');
    if (!cell || !table) return;
    event.preventDefault();
    event.stopPropagation();
    const root = event.currentTarget as HTMLElement;
    const column = cell.cellIndex;
    const from = {width: cell.getBoundingClientRect().width, x: event.clientX};
    const widthAt = (e: PointerEvent) => Math.round(Math.max(MIN_WIDTH, from.width + e.clientX - from.x));
    const onMove = (e: PointerEvent) =>
      Array.from(table.rows).forEach(row => {
        const at = row.cells[column];
        if (at) at.style.width = at.style.minWidth = `${widthAt(e)}px`;
      });
    const onUp = (e: PointerEvent) => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      root.style.cursor = '';
      const width = widthAt(e);
      if (width === Math.round(from.width)) return;
      editor.update(() => {
        const node = $getNearestNodeFromDOMNode(cell);
        const tableNode = node && $findMatchingParent(node, $isTableNode);
        if (!$isTableNode(tableNode)) return;
        tableNode.getChildren().forEach(row => {
          const at = $isTableRowNode(row) ? row.getChildAtIndex(column) : null;
          if ($isTableCellNode(at)) at.setWidth(width);
        });
      });
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
  };
}

type Place = {left: number; table: string; top: number};

export function TableActionsPlugin() {
  const [editor] = useLexicalComposerContext();
  const [place, setPlace] = useState<Place | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  useColumnWidths(editor);

  useEffect(() => {
    let frame = 0;
    const look = () => {
      frame = 0;
      const root = editor.getRootElement();
      const isHere = !!root?.contains(document.activeElement) || !!bar.current?.contains(document.activeElement);
      const found = isHere
        ? editor.getEditorState().read(() => {
            const selection = $getSelection();
            // While words are chosen, their own bar is there instead
            if (!$isTableSelection(selection) && !($isRangeSelection(selection) && selection.isCollapsed())) return null;
            const cell = $findMatchingParent(selection.anchor.getNode(), $isTableCellNode) as TableCellNode | null;
            return cell && {cell: cell.getKey(), table: $getTableNodeFromLexicalNodeOrThrow(cell).getKey()};
          })
        : null;
      const area = root?.closest('[data-editor-scroll]')?.getBoundingClientRect();
      const table = found && editor.getElementByKey(found.table)?.getBoundingClientRect();
      const row = found && editor.getElementByKey(found.cell)?.parentElement?.getBoundingClientRect();
      if (!found || !area || !table || !row || table.bottom < area.top + 40 || table.top > area.bottom - 20) return setPlace(null);
      // Above the table; when that has scrolled away, at the top of the text, but never over the line being written
      let top = Math.max(table.top - 42, area.top + 6);
      if (row.top < top + 38 && row.bottom > top) top = Math.min(row.bottom + 6, area.bottom - 44);
      const left = Math.max(area.left + 6, table.left);
      setPlace(prev => (prev && prev.top === top && prev.left === left && prev.table === found.table ? prev : {left, table: found.table, top}));
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(look);
    };
    const stop = editor.registerUpdateListener(soon);
    document.addEventListener('scroll', soon, true);
    document.addEventListener('focusin', soon);
    document.addEventListener('focusout', soon);
    window.addEventListener('resize', soon);
    return () => {
      cancelAnimationFrame(frame);
      stop();
      document.removeEventListener('scroll', soon, true);
      document.removeEventListener('focusin', soon);
      document.removeEventListener('focusout', soon);
      window.removeEventListener('resize', soon);
    };
  }, [editor]);

  useLayoutEffect(() => {
    const el = bar.current;
    if (el && place) el.style.left = `${Math.max(8, Math.min(place.left, window.innerWidth - el.offsetWidth - 8))}px`;
  }, [place]);

  if (!place) return null;
  const copy = async () => {
    const el = editor.getElementByKey(place.table);
    const table = el?.matches('table') ? el : el?.querySelector('table');
    if (!table) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({'text/html': new Blob([table.outerHTML], {type: 'text/html'}), 'text/plain': new Blob([(table as HTMLElement).innerText], {type: 'text/plain'})})]);
      notify('Table copied');
    } catch {
      notify('Could not copy the table.', {tone: 'error'});
    }
  };
  const action = (label: string, Icon: LucideIcon, run: () => void) => (
    <button aria-label={label} className={styles.tool} data-tip={label} onClick={() => editor.update(run)} type="button">
      <Icon strokeWidth={1.9} />
    </button>
  );
  return createPortal(
    <div aria-label="Table" className={styles.float} onMouseDown={stay} ref={bar} role="toolbar" style={{top: place.top}}>
      <span className={styles.floatLabel}>Row</span>
      {action('Add a row above', ArrowUpToLine, () => $insertTableRowAtSelection(false))}
      {action('Add a row below', ArrowDownToLine, () => $insertTableRowAtSelection(true))}
      {action('Delete this row', Minus, () => $deleteTableRowAtSelection())}
      <span className={styles.divider} />
      <span className={styles.floatLabel}>Column</span>
      {action('Add a column to the left', ArrowLeftToLine, () => $insertTableColumnAtSelection(false))}
      {action('Add a column to the right', ArrowRightToLine, () => $insertTableColumnAtSelection(true))}
      {action('Delete this column', Minus, () => $deleteTableColumnAtSelection())}
      <span className={styles.divider} />
      <button aria-label="Copy the table" className={styles.tool} data-tip="Copy the table" onClick={() => void copy()} type="button">
        <Copy strokeWidth={1.9} />
      </button>
      {action('Delete the table', Trash2, () => {
        const line = $createParagraphNode();
        $getNodeByKey(place.table)?.replace(line);
        line.select();
      })}
    </div>,
    document.body,
  );
}
