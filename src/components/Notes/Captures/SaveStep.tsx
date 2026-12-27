'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one finished capture with its buttons */
import {ArrowDownToLine, CircleCheck, CloudUpload, ExternalLink, FolderOpen, HardDrive, Image as ImageIcon, RotateCcw} from 'lucide-react';
import React from 'react';

import {driveViewPath} from '@/lib/driveFiles';
import {PAGES, type PageSize} from '@/lib/scrollCaptureStore';

import ui from '../shell/ui.module.css';
import styles from './ScrollCapture.module.css';
import {Facts} from './StageStep';
import type {ScrollCapture} from './useScrollCapture';

/** Higher than this, a browser can't make one picture of it */
const MAX_IMAGE_ROWS = 16000;

export default function SaveStep({capture, onOpenLibrary, onStartOver}: {capture: ScrollCapture; onOpenLibrary: () => void; onStartOver: () => void}) {
  const {choices, run, view} = capture;
  const {busy, saved} = view;
  const {folder, size} = choices;
  const isRecovered = view.stopReason.startsWith('Recovered');
  const isInDrive = saved.drive?.size === size;
  const isInFolder = saved.local?.size === size && saved.local.folder === folder;
  return (
    <div className={styles.split}>
      <div className={styles.paper}>
        {busy === 'seal' ? (
          <div aria-label="Finishing up" className={styles.wait}>
            <i />
            <i />
            <i />
          </div>
        ) : (
          // Pieces of a few thousand rows each. With their size known, only those in view are unpacked
          <div>
            {view.pictures.map(({rows, url}, i) => (
              <img alt={`The capture, piece ${i + 1} of ${view.pictures.length}`} height={rows} key={url} loading="lazy" src={url} width={view.width} />
            ))}
          </div>
        )}
      </div>
      <aside>
        <div>
          <h3>{busy === 'seal' ? 'Finishing up…' : 'Save the capture'}</h3>
          <Facts capture={capture} />
          {view.stopReason && (
            <p className={styles.note}>
              {view.stopReason}
              {!isRecovered && ' Everything up to that point is kept.'}
            </p>
          )}
          <Places capture={capture} />
          {view.localFailed && folder && (
            <p className={styles.note}>
              The browser needs your OK to save in {folder.name}. Press “Save to {folder.name}”.
            </p>
          )}
          {view.autoStatus === 'driveFailed' && <p className={styles.note}>Google Drive couldn’t be reached. The PDF is in your folder; try Drive again below.</p>}
          {view.autoStatus === 'downloaded' && (
            <p className={styles.note}>It couldn’t be saved to {choices.autoDrive ? 'Google Drive' : folder?.name || 'your folder'}, so the PDF was downloaded instead. It is in your Downloads folder.</p>
          )}
          {view.autoStatus === 'failed' && (
            <p className={styles.error} role="alert">
              It couldn’t be saved by itself, but this browser still has it. Use the buttons below, or open Scroll capture later to recover it.
            </p>
          )}

          <form
            onSubmit={e => {
              e.preventDefault();
              run.rename();
            }}>
            <label>
              <span>Name</span>
              <input autoComplete="off" autoFocus className={ui.field} data-1p-ignore onBlur={run.rename} onChange={e => run.setName(e.target.value)} onFocus={e => e.target.select()} spellCheck={false} value={view.name} />
            </label>
            {view.nameError && (
              <p className={styles.error} role="alert">
                {view.nameError}
              </p>
            )}
            <label>
              <span>Pages</span>
              <select className={ui.field} disabled={!!busy} onChange={e => run.change({size: e.target.value as PageSize})} value={size}>
                {(Object.keys(PAGES) as PageSize[]).map(key => (
                  <option key={key} value={key}>
                    {PAGES[key].label}
                  </option>
                ))}
              </select>
            </label>
          </form>

          <div className={styles.saves}>
            <button className={`${ui.btn} ${ui.primary}`} disabled={!!busy} onClick={run.downloadPdf} type="button">
              <ArrowDownToLine /> Download PDF
            </button>
            {folder && !isInFolder && (
              <button className={`${ui.btn} ${ui.outline}`} disabled={!!busy} onClick={run.saveToFolder} type="button">
                <HardDrive /> <span>{saved.local?.folder === folder ? `Replace it in ${folder.name}` : `Save to ${folder.name}`}</span>
              </button>
            )}
            {!isInDrive && (
              <button className={`${ui.btn} ${ui.outline}`} disabled={!!busy} onClick={run.saveToDrive} type="button">
                <CloudUpload /> {saved.drive ? 'Replace it in Google Drive' : 'Save to Google Drive'}
              </button>
            )}
            {view.rows <= MAX_IMAGE_ROWS && (
              <button className={`${ui.btn} ${ui.outline}`} disabled={!!busy} onClick={run.downloadPng} type="button">
                <ImageIcon /> Download as one image
              </button>
            )}
          </div>
          {view.error && (
            <p className={styles.error} role="alert">
              {view.error}
            </p>
          )}
        </div>
        <footer className={styles.pair}>
          <button className={ui.btn} disabled={!!busy} onClick={onOpenLibrary} type="button">
            <FolderOpen /> Saved captures
          </button>
          <button className={ui.btn} disabled={!!busy} onClick={onStartOver} type="button">
            <RotateCcw /> New capture
          </button>
        </footer>
      </aside>
    </div>
  );
}

const DOING = {drive: 'Saving to Google Drive', local: 'Saving to your folder', pdf: 'Making the PDF', png: 'Making the image', recover: '', seal: ''};

/** Where it is by now, and what is on its way there. */
function Places({capture}: {capture: ScrollCapture}) {
  const {busy, progress, saved} = capture.view;
  const doing = busy && DOING[busy];
  if (!doing && !saved.drive && !saved.local) return null;
  return (
    <ul className={styles.places}>
      {saved.local && (
        <li>
          <CircleCheck />
          <div>
            Saved on this computer <small>{saved.local.path}</small>
          </div>
        </li>
      )}
      {saved.drive && (
        <li>
          <CircleCheck />
          <div>
            Saved in Google Drive <small>Scroll captures / {saved.drive.name}</small>
            <span>
              <a href={driveViewPath(saved.drive.fileId)} rel="noopener noreferrer" target="_blank">
                Open
              </a>
              <a href={saved.drive.link} rel="noopener noreferrer" target="_blank">
                Show in Google Drive <ExternalLink />
              </a>
            </span>
          </div>
        </li>
      )}
      {doing && (
        <li>
          <div role="status">
            {doing}
            {progress > 0 && ` ${Math.round(progress * 100)}%`}
            <progress aria-label={doing} max={1} value={progress || undefined} />
          </div>
        </li>
      )}
    </ul>
  );
}
