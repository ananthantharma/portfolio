'use client';
/* eslint-disable react-memo/require-usememo -- React.memo on the line is what counts: its handlers never change */
import {ArrowDownToLine, Check, ChevronRight, ExternalLink, FileText, Folder, FolderOpen, Loader2, MoreHorizontal} from 'lucide-react';
import React from 'react';

import ui from '../shell/ui.module.css';
import {briefDate, bytesOf, type Capture, type CaptureFile, fullDate, isEarly, isPart, sizeOf} from './captures';
import styles from './Captures.module.css';
import RenameField from './RenameField';

export interface RowActions {
  check: (key: string) => void;
  download: (key: string) => void;
  menu: (e: React.MouseEvent, key: string) => void;
  open: (key: string) => void;
  pick: (e: React.MouseEvent, key: string) => void;
  renamed: (key: string, name: string | null) => void;
  toggle: (key: string) => void;
}
interface Props {
  capture: Capture;
  file?: CaptureFile;
  hasMenu: boolean;
  id: string;
  isBusy: boolean;
  isChecked: boolean;
  isLocal: boolean;
  isOn: boolean;
  isOpen: boolean;
  isRenaming: boolean;
  on: RowActions;
  query: string;
}

/** Each word that was searched for stands out. */
const Marks = React.memo(function Marks({query, text}: {query: string; text: string}) {
  const words = query.split(/\s+/).filter(Boolean);
  if (!words.length) return <>{text}</>;
  const parts = text.split(new RegExp(`(${words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'i'));
  return <>{parts.map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}</>;
});

const only = (run: (e: React.MouseEvent) => void) => (e: React.MouseEvent) => {
  e.stopPropagation(); // the line under it stays as it is
  run(e);
};
const stay = only(() => undefined);

/** One line: a capture's folder, a file in it, or a file on its own. */
const CaptureRow = React.memo(function CaptureRow({capture, file, hasMenu, id, isBusy, isChecked, isLocal, isOn, isOpen, isRenaming, on, query}: Props) {
  const {createdTime, name} = file || capture;
  const Icon = file ? FileText : isOpen ? FolderOpen : Folder;
  const act = isLocal ? 'Open' : 'Download';
  // The Tab key stops at the chosen line only; the arrow keys go from line to line
  const tabIndex = isOn ? 0 : -1;
  const button = {onDoubleClick: stay, tabIndex, type: 'button'} as const;
  return (
    <li
      data-key={id}
      data-kind={file ? 'file' : 'folder'}
      data-nested={!!file && capture.kind === 'folder'}
      data-on={isOn}
      onClick={e => on.pick(e, id)}
      onContextMenu={e => on.menu(e, id)}
      onDoubleClick={() => (file ? on.open(id) : on.toggle(id))}>
      {!file && (
        <button {...button} aria-expanded={isOpen} aria-label={`${isOpen ? 'Close' : 'Open'} folder ${name}`} className={styles.fold} onClick={only(() => on.toggle(id))}>
          <ChevronRight />
        </button>
      )}
      <span className={styles.kind} data-tone={!file ? 'folder' : isPart(file) ? 'part' : 'pdf'}>
        <Icon />
        <button {...button} aria-checked={isChecked} aria-label={`Select ${name}`} onClick={only(() => on.check(id))} role="checkbox">
          <Check />
        </button>
      </span>
      {isRenaming ? (
        <RenameField file={file} name={name} onDone={to => on.renamed(id, to)} />
      ) : (
        <span className={styles.title}>
          <button aria-current={isOn || undefined} className={styles.name} data-main tabIndex={tabIndex} type="button">
            <Marks query={query} text={file ? name : name.replace(/ ?\(stopped early\)/i, '')} />
          </button>
          {!file && isEarly(capture) && <small className={styles.early}>stopped early</small>}
          {!file && capture.files.length > 1 && <small className={styles.count}>{capture.files.length}</small>}
        </span>
      )}
      <span className={styles.facts}>
        <time data-tip={fullDate(createdTime) || undefined} dateTime={createdTime}>{briefDate(createdTime)}</time>
        <span>{sizeOf(file ? file.size : bytesOf(capture))}</span>
      </span>
      <span className={styles.acts} data-busy={isBusy}>
        <button
          {...button}
          aria-label={`${act} ${name}`}
          className={`${ui.iconBtn} ${ui.small}`}
          data-tip={file || isLocal ? act : 'Download every file in this folder'}
          disabled={isBusy || (!file && !capture.files.length)}
          onClick={only(() => (isLocal ? on.open : on.download)(id))}>
          {isBusy ? <Loader2 className={styles.spin} /> : isLocal ? <ExternalLink /> : <ArrowDownToLine />}
        </button>
        <button
          {...button}
          aria-expanded={hasMenu}
          aria-haspopup="menu"
          aria-label={`More for ${name}`}
          className={`${ui.iconBtn} ${ui.small}`}
          data-tip="More"
          onClick={only(e => on.menu(e, id))}>
          <MoreHorizontal />
        </button>
      </span>
    </li>
  );
});

export default CaptureRow;
