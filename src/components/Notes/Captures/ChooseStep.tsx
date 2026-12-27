'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- drawn once, before anything runs */
import {ArrowDownToLine, CircleCheck, Crop, FolderOpen, MonitorUp} from 'lucide-react';
import React from 'react';

import ui from '../shell/ui.module.css';
import {fullDate, plural} from './captures';
import {canFloat} from './floating';
import {pagesFor} from './live';
import styles from './ScrollCapture.module.css';
import {canShare} from './ScrollCaptureWindow';
import type {ScrollCapture} from './useScrollCapture';

export default function ChooseStep({capture, onOpenLibrary}: {capture: ScrollCapture; onOpenLibrary: () => void}) {
  const {choices, run, unsaved, view} = capture;
  const isPossible = canShare();
  const places = [choices.autoDrive && 'Google Drive', choices.folder && `“${choices.folder.name}” on this computer`].filter(Boolean);
  return (
    <div className={styles.intro}>
      {unsaved.length > 0 && (
        <section aria-label="Not saved yet" className={styles.unsaved}>
          <h3>Not saved yet</h3>
          <ul>
            {unsaved.map(s => (
              <li key={s.id}>
                <div>
                  <b>{fullDate(new Date(s.startedAt).toISOString())}</b>
                  <small>
                    {s.rows.toLocaleString()} px, about {plural(pagesFor(s.rows, s.width, 'letter'), 'page')}
                    {s.parts.length > 0 && `, ${plural(s.parts.length, 'part')} already in Drive`}
                  </small>
                </div>
                <button className={ui.btn} disabled={!!view.busy} onClick={() => run.discard(s)} type="button">
                  Discard
                </button>
                <button className={`${ui.btn} ${ui.outline}`} disabled={!!view.busy} onClick={() => run.recover(s)} type="button">
                  Recover
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <h3>Turn a long scrolling window into one PDF</h3>
      <p>For chat threads, reports and apps that don’t print well. Nothing to install.</p>
      <ol>
        <li>
          <MonitorUp /> Share the window that has the content.
        </li>
        <li>
          <Crop /> Draw a box around just the part that scrolls, without toolbars and headers.
        </li>
        <li>
          <ArrowDownToLine /> Scroll down in that window at a steady pace, less than a screen at a time: after a bigger jump, lines can be missing. A small floating window shows how it goes.
        </li>
        <li>
          <CircleCheck /> Stop. {places.length ? `It is saved to ${places.join(' and ')} as one PDF` : 'You save it as one PDF'}, with page breaks between lines.
        </li>
      </ol>
      <p>
        Long captures are safe: {places.length > 0 && 'a part is saved every 15 minutes while you scroll, and '}if the page closes or crashes, you can recover it here.
        {isPossible && !canFloat() && ' This browser can’t float the controls over other apps, so keep this window visible beside the one you scroll.'}
      </p>

      {!isPossible && <p className={styles.note}>This browser can’t share other windows. Use Chrome or Edge on a computer.</p>}
      {view.error && (
        <p className={styles.error} role="alert">
          {view.error}
        </p>
      )}
      <footer>
        {isPossible && (
          <button autoFocus className={`${ui.btn} ${ui.primary}`} disabled={!!view.busy} onClick={run.choose} type="button">
            <MonitorUp /> Choose a window
          </button>
        )}
        <button className={`${ui.btn} ${isPossible ? ui.outline : ui.primary}`} onClick={onOpenLibrary} type="button">
          <FolderOpen /> Saved captures
        </button>
      </footer>
    </div>
  );
}
