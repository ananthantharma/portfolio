'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- drawn only while it is open; its lines are memoized */
import {ArrowDownToLine, Check, ExternalLink, FolderOpen, GalleryVerticalEnd, HardDrive, Link2, Pencil, Plus, Search, Trash2, X} from 'lucide-react';
import React, {useRef, useState} from 'react';

import {notify} from '../shell/feedback';
import {modKey} from '../shell/keys';
import lib from '../shell/library.module.css';
import {type MenuEntry, useMenu} from '../shell/Menu';
import Resizer from '../shell/Resizer';
import ui from '../shell/ui.module.css';
import {useStable} from '../shell/useStable';
import Window, {CloseButton, type FrameControls, MaxButton} from '../shell/Window';
import {useMedia} from '../useMedia';
import CaptureRow, {type RowActions} from './CaptureRow';
import {fileLink, folderLink, type Source, viewLink, words} from './captures';
import styles from './Captures.module.css';
import EmptyList, {emptinessOf, OldList} from './EmptyList';
import {ChosenBar, ListBar, ListHead, WhereLine} from './ListBar';
import Preview from './Preview';
import {fileOf, filesOf, isNested, keyOf, nameOf, type Row} from './tree';
import {useCaptures} from './useCaptures';
import {useListKeys} from './useListKeys';
import {read, write} from './useScrollCapture';
import {useTree} from './useTree';

const PANE_KEY = 'SCROLL_CAPTURES_PANE'; // the width of the list
const USUAL_WIDTH = 520;
const MIN_WIDTH = 300;
const MAX_WIDTH = 900;
const readWidth = () => {
  const width = Number(read(PANE_KEY));
  return width >= MIN_WIDTH && width <= MAX_WIDTH ? width : USUAL_WIDTH;
};

/** The scroll captures you saved, in Google Drive or in a folder on this computer: each a folder with its PDF. */
export default function CapturesWindow({isOpen, onClose, onNewCapture}: {isOpen: boolean; onClose: () => void; onNewCapture: () => void}) {
  if (!isOpen) return null;
  return (
    <Window height="min(820px, 92dvh)" label="Captures" maxKey="CAPTURES_WINDOW_MAX" onClose={onClose} width="1240px">
      {frame => <Board frame={frame} onNewCapture={onNewCapture} />}
    </Window>
  );
}

function Board({frame, onNewCapture}: {frame: FrameControls; onNewCapture: () => void}) {
  const captures = useCaptures();
  const isLocal = captures.source === 'local';
  const tree = useTree(captures.list);
  const {checked, chosen, current, query, rows} = tree;
  const [width, setWidth] = useState(readWidth);
  // In the list, or in the title of the capture itself
  const [renaming, setRenaming] = useState<{isTitle: boolean; key: string} | null>(null);
  const [busy, setBusy] = useState<string[]>([]);
  const [isShown, setIsShown] = useState(false);
  const {anchor, menu, open: openMenu} = useMenu();
  const isNarrow = useMedia('(max-width: 900px)');
  const isPhone = useMedia('(max-width: 760px)');
  const search = useRef<HTMLInputElement>(null);
  const column = useRef<HTMLElement>(null);
  /** With little room the capture lies over the list, once one is pressed. */
  const isCovered = isNarrow && isShown && !!current;
  const why = emptinessOf(captures, rows.length > 0);
  const isAlone = !!why && !['loading', 'nothing found'].includes(why);

  // ─── What can be done ──────────────────────────────────────────────────────
  const openFile = (row: Row) => {
    const file = fileOf(row);
    if (!file) return;
    if (!isLocal) return void window.open(viewLink(file), '_blank', 'noopener');
    const tab = window.open('', '_blank'); // opened now, while it still counts as a click, then pointed at the file
    if (!tab) return notify('The browser blocked the new tab. Allow pop-ups for this page.', {tone: 'error'});
    captures.linkTo(file).then(
      url => {
        tab.location.href = url;
        setTimeout(() => URL.revokeObjectURL(url), 60_000); // time to load it
      },
      () => {
        tab.close();
        notify(`“${file.name}” can’t be read any more`, {tone: 'error'});
      },
    );
  };
  const download = async (which: Row[], key = which[0].key) => {
    const files = filesOf(which);
    if (!files.length) return notify('There is no file in it', {tone: 'error'});
    setBusy(now => [...now, key]);
    try {
      for (const file of files) await captures.download(file);
    } catch (cause) {
      const name = files.length === 1 ? files[0].name : nameOf(which[0]);
      notify(`“${name}” wasn’t downloaded. ${words(cause, '')}`.trim(), {action: {label: 'Try again', run: () => void download(which, key)}, tone: 'error'});
    } finally {
      setBusy(now => now.filter(k => k !== key));
    }
  };
  const remove = (which: Row[]) => {
    tree.makeWay(which);
    captures.remove(which);
    setIsShown(false);
  };
  const renamed = async (row: Row, name: string | null) => {
    setRenaming(null);
    if (name === null) return;
    try {
      tree.moved(row, await captures.rename(row, name));
    } catch (cause) {
      notify(`It keeps its old name. ${words(cause, '')}`.trim(), {action: {label: 'Try again', run: () => void renamed(row, name)}, tone: 'error'});
    }
  };
  const copyLink = (row: Row) =>
    void navigator.clipboard.writeText(row.file ? fileLink(row.file) : folderLink(row.capture)).then(
      () => notify('Link copied'),
      () => notify('Could not copy the link', {tone: 'error'}),
    );
  const changeSource = (next: Source) => {
    if (next === captures.source) return;
    captures.changeSource(next);
    tree.reset();
    setIsShown(false);
  };
  const resize = (to: number | null) => {
    setWidth(to || USUAL_WIDTH);
    write(PANE_KEY, String(to || USUAL_WIDTH));
  };

  const entries = (row: Row): MenuEntry[] => {
    const {capture, file, isOpen, key} = row;
    const hasFile = !!fileOf(row);
    const keys = (text: string) => (isPhone ? undefined : text);
    return [
      !file && {hint: keys(isOpen ? '←' : '→'), Icon: FolderOpen, label: isOpen ? 'Close folder' : 'Open folder', onSelect: () => tree.fold(row)},
      {disabled: !hasFile, hint: keys(file ? 'Enter' : modKey('Enter')), Icon: ExternalLink, label: file ? 'Open' : 'Open capture', onSelect: () => openFile(row)},
      {disabled: !hasFile, Icon: ArrowDownToLine, label: isLocal ? 'Save a copy to Downloads' : !file && capture.files.length > 1 ? 'Download all files' : 'Download', onSelect: () => void download([row])},
      {kind: 'separator'},
      !isLocal && {Icon: HardDrive, label: 'Show in Google Drive', onSelect: () => window.open(folderLink(capture), '_blank', 'noopener')},
      !isLocal && {Icon: Link2, label: 'Copy link', onSelect: () => copyLink(row)},
      {hint: keys('F2'), Icon: Pencil, label: 'Rename', onSelect: () => setRenaming({isTitle: false, key})},
      {hint: keys('Space'), Icon: Check, label: checked.has(key) ? 'Unselect' : 'Select', onSelect: () => tree.check(key)},
      {kind: 'separator'},
      {danger: true, hint: keys('Del'), Icon: Trash2, label: file ? 'Delete file' : 'Delete folder', onSelect: () => remove([row])},
    ];
  };
  const withRow = (key: string, run: (row: Row) => void) => {
    const row = tree.find(key);
    if (row) run(row);
  };
  const on = useStable<RowActions>({
    check: tree.check,
    download: key => withRow(key, row => void download([row])),
    menu: (e, key) =>
      withRow(key, row => {
        tree.pick(key);
        openMenu(e, entries(row), nameOf(row), e.type === 'contextmenu' ? 'start' : 'end');
      }),
    open: key => withRow(key, openFile),
    pick: (e, key) => {
      // With some ticked, a tap on a phone ticks the next one
      if (e.ctrlKey || e.metaKey || (isPhone && chosen.length)) return tree.check(key);
      if (e.shiftKey) return tree.checkTo(key);
      tree.pick(key);
      setIsShown(true);
    },
    renamed: (key, name) => withRow(key, row => void renamed(row, name)),
    toggle: key => withRow(key, row => tree.fold(row)),
  });
  useListKeys(search, {
    back: () => {
      if (isCovered) setIsShown(false);
      else if (chosen.length) tree.clearChecks();
      else if (query) tree.search('');
      else return false;
      return true;
    },
    check: () => current && tree.check(current.key),
    checkAll: tree.checkAll,
    create: onNewCapture,
    enter: isDirect => current && (current.file || isDirect ? openFile(current) : tree.fold(current)),
    into: () => {
      if (!current || current.file) return;
      if (!current.isOpen) tree.fold(current, true);
      else if (current.capture.files.length) tree.step(1, false);
    },
    out: () => {
      if (!current) return;
      if (!isNested(current)) tree.fold(current, false);
      else tree.pick(keyOf(current.capture));
    },
    remove: () => (chosen.length ? remove(chosen) : current && remove([current])),
    rename: () => current && setRenaming({isTitle: isCovered, key: current.key}),
    step: tree.step,
  });

  return (
    <>
      <header className={`${lib.head} ${styles.top}`}>
        <h2>
          <GalleryVerticalEnd /> Captures
        </h2>
        <label className={ui.search}>
          <Search />
          <input aria-label="Search captures" autoFocus={!isPhone} onChange={e => tree.search(e.target.value)} placeholder="Search names, dates and files" ref={search} type="search" value={query} />
          {query ? (
            <button aria-label="Clear the search" className={`${ui.iconBtn} ${ui.small}`} onClick={() => tree.search('')} type="button">
              <X />
            </button>
          ) : (
            !isPhone && <kbd className={ui.kbd}>/</kbd>
          )}
        </label>
        <div className={lib.ends}>
          <button aria-label="New capture" className={`${ui.btn} ${ui.primary}`} data-tip-keys="N" onClick={onNewCapture} type="button">
            <Plus /> {!isPhone && 'New capture'}
          </button>
          {!isPhone && <MaxButton isMax={frame.isMax} onToggle={frame.toggleMax} />}
          <CloseButton onClose={() => void frame.close()} />
        </div>
      </header>

      <div className={`${lib.body} ${styles.body}`} data-covered={isCovered}>
        <section aria-label="List" className={styles.list} data-alone={isAlone} ref={column} style={{['--captures-list' as string]: `${width}px`}}>
          {chosen.length > 0 ? (
            <ChosenBar count={chosen.length} isBusy={busy.includes('chosen')} isLocal={isLocal} on={{clear: tree.clearChecks, download: () => void download(chosen, 'chosen'), remove: () => remove(chosen)}} />
          ) : (
            <ListBar captures={captures} onSource={changeSource} />
          )}
          <WhereLine captures={captures} />
          <div className={`${lib.scroll} ${styles.scroll}`} data-busy={captures.isBusy} ref={tree.lines}>
            {captures.error && captures.list && <OldList captures={captures} />}
            <EmptyList captures={captures} onNewCapture={onNewCapture} query={query} why={why} />
            {rows.length > 0 && (
              <>
                <ListHead tree={tree} />
                <ul aria-label="Captures" className={styles.rows} data-choosing={chosen.length > 0}>
                  {rows.map(({capture, file, isOpen, key}) => (
                    <CaptureRow
                      capture={capture}
                      file={file}
                      hasMenu={!!anchor && key === current?.key}
                      id={key}
                      isBusy={busy.includes(key)}
                      isChecked={checked.has(key)}
                      isLocal={isLocal}
                      isOn={key === current?.key}
                      isOpen={!!isOpen}
                      isRenaming={renaming?.key === key && !renaming.isTitle}
                      key={key}
                      on={on}
                      query={query}
                    />
                  ))}
                </ul>
              </>
            )}
          </div>
          {!isNarrow && !isAlone && <Resizer edge="right" label="Width of the list" max={MAX_WIDTH} min={MIN_WIDTH} name="--captures-list" onChange={resize} target={column} width={width} />}
        </section>

        {current && (!isNarrow || isShown) && (
          <Preview
            isBusy={busy.includes(current.key)}
            isLocal={isLocal}
            isRenaming={renaming?.key === current.key && renaming.isTitle}
            linkTo={captures.linkTo}
            on={{
              copyLink: () => copyLink(current),
              download: () => void download([current]),
              open: () => openFile(current),
              remove: () => remove([current]),
              rename: () => setRenaming({isTitle: true, key: current.key}),
              renamed: name => void renamed(current, name),
            }}
            onBack={isNarrow ? () => setIsShown(false) : undefined}
            row={current}
            withPages={!isPhone}
          />
        )}
        {!current && !isNarrow && !isAlone && <section className={styles.preview} />}
      </div>
      {menu}
    </>
  );
}
