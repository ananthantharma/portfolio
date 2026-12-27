'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- the one capture that is shown */
import {ArrowDownToLine, ArrowLeft, ExternalLink, HardDrive, Link2, Loader2, Pencil, Trash2} from 'lucide-react';
import React, {useEffect, useState} from 'react';

import ui from '../shell/ui.module.css';
import {baseOf, bytesOf, type CaptureFile, folderLink, fullDate, isPart, plural, sizeOf, viewLink} from './captures';
import styles from './Captures.module.css';
import RenameField from './RenameField';
import {fileOf, type Row} from './tree';

interface Props {
  isBusy: boolean;
  isLocal: boolean;
  isRenaming: boolean;
  linkTo: (file: CaptureFile) => Promise<string>;
  on: {copyLink: () => void; download: () => void; open: () => void; remove: () => void; rename: () => void; renamed: (name: string | null) => void};
  /** Given when it lies over the list */
  onBack?: () => void;
  row: Row;
  /** A phone can't show a PDF inside a page: there it only opens on its own */
  withPages: boolean;
}

/** One capture: its pages, and everything that can be done with it. */
export default function Preview({isBusy, isLocal, isRenaming, linkTo, on, onBack, row, withPages}: Props) {
  const {capture, file} = row;
  const shown = fileOf(row);
  const saved = fullDate((file || capture).createdTime);
  const size = sizeOf(file ? file.size : bytesOf(capture));
  const count = capture.files.length;
  const title = file ? baseOf(file.name) : capture.name;
  return (
    <section aria-label="Preview" className={styles.preview}>
      <header>
        {onBack && (
          <button aria-label="Back to the list" className={ui.iconBtn} onClick={onBack} type="button">
            <ArrowLeft />
          </button>
        )}
        <div>
          {isRenaming ? (
            <RenameField file={file} name={(file || capture).name} onDone={on.renamed} />
          ) : (
            <h3>
              <button aria-label={`Rename ${title}`} data-tip="Rename" data-tip-keys="F2" data-title onClick={on.rename} type="button">
                <span>{title}</span> <Pencil />
              </button>
            </h3>
          )}
          <p>
            {file && capture.kind === 'folder' && <span>In {capture.name}</span>}
            {!file && <span>{count ? plural(count, 'file') : 'No files'}</span>}
            {size && <span>{size}</span>}
            {saved && <span>Saved {saved}</span>}
            {file && isPart(file) && <span>Saved part way through the capture</span>}
          </p>
        </div>
      </header>
      <div className={styles.does}>
        {isLocal ? (
          <button className={`${ui.btn} ${ui.outline}`} disabled={!shown} onClick={on.open} type="button">
            <ExternalLink /> Open
          </button>
        ) : (
          shown && (
            <a className={`${ui.btn} ${ui.outline}`} href={viewLink(shown)} rel="noopener noreferrer" target="_blank">
              <ExternalLink /> Open
            </a>
          )
        )}
        <button className={`${ui.btn} ${ui.outline}`} data-tip={isLocal ? 'Another copy, in your Downloads folder' : undefined} disabled={isBusy || !shown} onClick={on.download} type="button">
          {isBusy ? <Loader2 className={styles.spin} /> : <ArrowDownToLine />}
          {isLocal ? 'Save a copy' : !file && count > 1 ? `Download all ${count}` : 'Download'}
        </button>
        {!isLocal && (
          <>
            <a className={ui.btn} href={folderLink(capture)} rel="noopener noreferrer" target="_blank">
              <HardDrive /> Show in Google Drive
            </a>
            <button className={ui.btn} onClick={on.copyLink} type="button">
              <Link2 /> Copy link
            </button>
          </>
        )}
        <button aria-label={`Delete ${title}`} className={ui.iconBtn} data-tip={file ? 'Delete this file' : 'Delete this folder'} data-tip-keys="Del" onClick={on.remove} type="button">
          <Trash2 /> <span>Delete</span>
        </button>
      </div>
      {!shown ? <p className={styles.nothing}>This folder is empty.</p> : withPages && <Pages file={shown} key={shown.id} linkTo={isLocal ? linkTo : null} />}
    </section>
  );
}

/** Moving through the list with the arrow keys doesn't load everything on the way, only where it stops. */
const PAUSE = 160;

function Pages({file, linkTo}: {file: CaptureFile; linkTo: Props['linkTo'] | null}) {
  const [src, setSrc] = useState('');
  const [isBroken, setIsBroken] = useState(false);
  const {id} = file;
  useEffect(() => {
    let made = '';
    let isOver = false;
    const show = async () => {
      if (!linkTo) return setSrc(`${viewLink(file)}?embed=1`);
      try {
        const url = await linkTo(file);
        if (isOver) return URL.revokeObjectURL(url);
        made = url;
        setSrc(url);
      } catch {
        if (!isOver) setIsBroken(true);
      }
    };
    const timer = setTimeout(() => void show(), PAUSE);
    return () => {
      isOver = true;
      clearTimeout(timer);
      if (made) URL.revokeObjectURL(made);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new name is still the same file
  }, [id, linkTo]);
  if (isBroken) return <p className={styles.nothing}>This file can’t be read any more. Refresh the list to see what is there now.</p>;
  if (!src) return <div aria-label="Opening" className={styles.opening} role="status" />;
  return <iframe className={styles.pages} src={src} title={`Preview of ${file.name}`} />;
}
