'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one small window; what changes all the time is a few numbers */
import {Check, ScanLine} from 'lucide-react';
import React from 'react';

import {askFirst, notify} from '../shell/feedback';
import Window, {useBeforeClose} from '../shell/Window';
import ChooseStep from './ChooseStep';
import {isSafe, type Phase} from './live';
import SaveStep from './SaveStep';
import styles from './ScrollCapture.module.css';
import StageStep from './StageStep';
import {type ScrollCapture, useScrollCapture} from './useScrollCapture';

const STEPS = ['Choose a window', 'Mark the area', 'Scroll', 'Save'];
const AT: Record<Phase, number> = {capturing: 2, done: 3, intro: 0, paused: 2, select: 1};
export const canShare = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;

/** Turns a long scrolling window into one picture and PDF. It starts fresh each time it is opened. */
export default function ScrollCaptureWindow({isOpen, onClose, onOpenLibrary}: {isOpen: boolean; onClose: () => void; onOpenLibrary: () => void}) {
  const capture = useScrollCapture();
  if (!isOpen) return null;
  const {phase} = capture.view;
  const isWide = phase !== 'intro';
  return (
    <Window
      Icon={ScanLine}
      actions={
        canShare() && (
          <ol aria-label="Steps" className={styles.steps}>
            {STEPS.map((step, i) => (
              <li aria-current={i === AT[phase] ? 'step' : undefined} data-done={i < AT[phase]} key={step}>
                <span>{i < AT[phase] ? <Check /> : i + 1}</span>
                {step}
              </li>
            ))}
          </ol>
        )
      }
      height={isWide ? 'min(740px, 92dvh)' : undefined}
      label="Scroll capture"
      onClose={onClose}
      title="Scroll capture"
      width={isWide ? '1120px' : '640px'}>
      <Steps capture={capture} onOpenLibrary={onOpenLibrary} />
    </Window>
  );
}

function Steps({capture, onOpenLibrary}: {capture: ScrollCapture; onOpenLibrary: () => void}) {
  const {run, view} = capture;
  /** Nothing is lost by closing without a word: a capture that runs is stopped and kept, an unsaved one is pointed out. */
  const mayClose = async () => {
    if (view.phase === 'capturing' || view.phase === 'paused') {
      if (await askFirst({body: 'What was captured so far is kept, and you can save it.', confirmLabel: 'Stop and save', title: 'Stop capturing?'})) run.finish();
      return false;
    }
    if (view.phase !== 'done') return true;
    if (view.busy) {
      notify('Still saving. Close it when that is done.');
      return false;
    }
    if (isSafe(view.saved)) return true;
    return view.canRecover
      ? askFirst({body: 'It stays in this browser: open Scroll capture again to recover it.', confirmLabel: 'Close', title: 'Close without saving?'})
      : askFirst({body: 'It isn’t saved anywhere, and this browser couldn’t keep a copy.', confirmLabel: 'Close and lose it', danger: true, title: 'Close without saving?'});
  };
  useBeforeClose(mayClose);
  const leaveFor = async (go: () => void) => {
    if (await mayClose()) go();
  };
  if (view.phase === 'intro') return <ChooseStep capture={capture} onOpenLibrary={onOpenLibrary} />;
  if (view.phase === 'done') return <SaveStep capture={capture} onOpenLibrary={() => void leaveFor(onOpenLibrary)} onStartOver={() => void leaveFor(run.startOver)} />;
  // The same shared window for marking and for capturing: its video has to stay
  return <StageStep capture={capture} key={view.share} />;
}
