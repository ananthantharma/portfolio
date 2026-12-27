'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- the row itself is memoized */
import {Download, Loader2, MoreHorizontal} from 'lucide-react';
import React, {memo} from 'react';

import {Marked} from '../Contacts/parts';
import ui from '../shell/ui.module.css';
import styles from './Drive.module.css';
import {changedOn, downloadsOf, type DriveFile, isFolder, kindOf, linkOf, sizeOf} from './kinds';

export interface FileActions {
  download: (file: DriveFile, format?: string) => void;
  menu: (e: React.MouseEvent, file: DriveFile) => void;
  open: (file: DriveFile) => void;
}
interface Props {
  file: DriveFile;
  isDownloading: boolean;
  on: FileActions;
  query: string;
}

/** One line of a folder. A folder opens here, a file in a new tab. */
const FileRow = memo(function FileRow({file, isDownloading, on, query}: Props) {
  const {Icon, label, tone} = kindOf(file.mimeType);
  const main = downloadsOf(file)[0];
  const name = <Marked query={query} text={file.name} />;
  return (
    <li
      data-id={file.id}
      onContextMenu={e => {
        e.preventDefault();
        on.menu(e, file);
      }}>
      <span className={styles.kind} data-tip={label} data-tone={tone}>
        <Icon />
      </span>
      <span className={styles.name}>
        {isFolder(file) ? (
          <button data-main data-name onClick={() => on.open(file)} type="button">
            {name}
          </button>
        ) : (
          <a data-main data-name href={linkOf(file)} rel="noopener noreferrer" target="_blank">
            {name}
          </a>
        )}
      </span>
      <span className={styles.facts}>
        <span className={styles.when}>{changedOn(file.modifiedTime)}</span>
        <span className={styles.size}>{sizeOf(file.size)}</span>
      </span>
      <span className={styles.acts}>
        {main && (
          <button aria-label={`${main.label} ${file.name}`} className={ui.iconBtn} data-tip={main.label} disabled={isDownloading} onClick={() => on.download(file, main.format)} type="button">
            {isDownloading ? <Loader2 className={styles.spin} /> : <Download />}
          </button>
        )}
        <button aria-haspopup="menu" aria-label={`More for ${file.name}`} className={ui.iconBtn} data-tip="More" onClick={e => on.menu(e, file)} type="button">
          <MoreHorizontal />
        </button>
      </span>
    </li>
  );
});

export default FileRow;
