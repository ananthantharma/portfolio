'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- the shared window beside a few controls; the numbers change with every look */
import {Pause, Play, Square} from 'lucide-react';
import React, {useEffect, useState} from 'react';

import {folderSupported} from '@/lib/localSaveFolder';

import ui from '../shell/ui.module.css';
import {plural} from './captures';
import {type Box, pagesFor, WHOLE} from './live';
import styles from './ScrollCapture.module.css';
import type {ScrollCapture} from './useScrollCapture';

const percent = (n: number) => `${n * 100}%`;

/** The shared window: first to mark the part that scrolls, then to see it being captured. */
export default function StageStep({capture}: {capture: ScrollCapture}) {
  const {box, run, video, view} = capture;
  const isMarking = view.phase === 'select';
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    v.srcObject = run.stream();
    void v.play().catch(() => undefined);
  }, [run, video]);

  // While drawing: from where, and the box there was, in case this turns out to be just a click
  const [from, setFrom] = useState<{box: Box | null; x: number; y: number} | null>(null);
  const pointIn = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))};
  };
  const stop = () => {
    if (!from) return;
    if (!box || box.w < 0.02 || box.h < 0.02) run.setBox(from.box);
    setFrom(null);
  };

  return (
    <div className={styles.split}>
      <div className={styles.stage}>
        <div>
          <video aria-label="The shared window" muted playsInline ref={video} />
          <div
            data-stage={isMarking || undefined}
            onPointerCancel={stop}
            onPointerDown={e => {
              if (!isMarking || e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              setFrom({box, ...pointIn(e)});
            }}
            onPointerMove={e => {
              if (!from) return;
              const p = pointIn(e);
              run.setBox({h: Math.abs(p.y - from.y), w: Math.abs(p.x - from.x), x: Math.min(p.x, from.x), y: Math.min(p.y, from.y)});
            }}
            onPointerUp={stop}>
            {box && <span data-mark style={{height: percent(box.h), left: percent(box.x), top: percent(box.y), width: percent(box.w)}} />}
          </div>
        </div>
      </div>
      {isMarking ? <Marking capture={capture} /> : <Running capture={capture} />}
    </div>
  );
}

function Marking({capture}: {capture: ScrollCapture}) {
  const {box, choices, lastBox, run, view} = capture;
  const [before] = useState(lastBox);
  const {autoDrive, folder, isFolderOk} = choices;
  return (
    <aside>
      <div>
        <h3>Mark the part that scrolls</h3>
        <p>Drag on the picture to draw a box. Leave out toolbars, headers and side bars. Draw again to redo it.</p>
        <div className={styles.row}>
          <button className={`${ui.btn} ${ui.outline}`} onClick={() => run.setBox(WHOLE)} type="button">
            Use the whole window
          </button>
          {before && (
            <button className={`${ui.btn} ${ui.outline}`} onClick={() => run.setBox(before)} type="button">
              Same as last time
            </button>
          )}
        </div>
        <h3>Save it by itself</h3>
        <label className={styles.check}>
          <input checked={autoDrive} onChange={e => run.change({autoDrive: e.target.checked})} type="checkbox" />
          <span>
            To Google Drive
            <small>A part every 15 minutes, and the whole when it ends, even if a problem stops it. Folder: Scroll captures</small>
          </span>
        </label>
        {folderSupported() && (
          <label className={styles.check}>
            <input checked={!!folder} onChange={e => (e.target.checked ? void run.pickFolder() : run.dropFolder())} type="checkbox" />
            <span>
              To a folder on this computer
              <small>{folder ? `Folder: ${folder.name}. Used for every capture until you uncheck this.` : 'You pick it once; it is used until you uncheck this.'}</small>
            </span>
          </label>
        )}
        {folder && (
          <div className={styles.links}>
            <button onClick={() => void run.pickFolder()} type="button">
              Change folder
            </button>
            {!isFolderOk && (
              <button data-tone="warn" onClick={() => void run.allowFolder()} type="button">
                Allow saving to {folder.name}
              </button>
            )}
          </div>
        )}
      </div>
      <footer>
        {view.error && (
          <p className={styles.error} role="alert">
            {view.error}
          </p>
        )}
        <button className={`${ui.btn} ${ui.primary}`} disabled={!box} onClick={run.start} type="button">
          <Play /> Start capturing
        </button>
        <button className={ui.btn} onClick={run.choose} type="button">
          Choose a different window
        </button>
      </footer>
    </aside>
  );
}

function Running({capture}: {capture: ScrollCapture}) {
  const {choices, preview, run, view} = capture;
  const isPaused = view.phase === 'paused';
  useEffect(() => run.drawPreview(), [run]);
  return (
    <aside>
      <div>
        <h3 className={styles.state} data-paused={isPaused}>
          {isPaused ? 'Paused' : 'Capturing'}
        </h3>
        <p>{view.isFloating ? 'Switch to the other window and scroll down. The floating window has the same buttons.' : 'Switch to the other window and scroll down, then come back here to stop.'}</p>
        <Facts capture={capture} />
        <p className={styles.warn} role="status">
          {view.warn}
        </p>
        <canvas aria-label="The newest part" height={384} ref={preview} role="img" width={480} />
        {view.partNote && <p>{view.partNote}</p>}
        {view.skips > 0 && <p>Skipped ahead {plural(view.skips, 'time')} after a fast scroll. A dashed line in the PDF marks where.</p>}
        {!choices.autoDrive && !choices.folder && <p>Nothing is saved by itself: you save it when you stop.</p>}
      </div>
      <footer className={styles.pair}>
        <button className={`${ui.btn} ${ui.outline}`} onClick={run.togglePause} type="button">
          {isPaused ? <Play /> : <Pause />}
          {isPaused ? 'Resume' : 'Pause'}
        </button>
        <button className={`${ui.btn} ${ui.primary}`} onClick={run.finish} type="button">
          <Square /> Stop and save
        </button>
      </footer>
    </aside>
  );
}

/** How much there is, as pixels and pages. */
export function Facts({capture}: {capture: ScrollCapture}) {
  const {choices, view} = capture;
  return (
    <p className={styles.facts} data-rows={view.rows}>
      <b>{view.rows.toLocaleString()} px</b>
      <b>{plural(view.rows ? pagesFor(view.rows, view.width, choices.size) : 0, 'page')}</b>
    </p>
  );
}
