'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one window; its pictures don't go through React */
import {Video} from 'lucide-react';
import React from 'react';

import ui from '../shell/ui.module.css';
import Window from '../shell/Window';
import styles from './Camera.module.css';
import {type Phase, useCamera} from './useCamera';

const STATE: Record<Phase, string> = {
  connecting: 'Connecting',
  error: 'Not connected',
  live: 'Live',
  offline: 'Offline',
  stopped: 'Stopped',
  waiting: 'Connected',
};
const timeOf = (date: Date | null) => (date ? date.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit', second: '2-digit'}) : '');

/** The live picture of the owner's camera. It only sends while this window is open. */
export default function CameraWindow({onClose}: {onClose: () => void}) {
  const {error, isLate, lastAt, pace, phase, picture, retry} = useCamera();

  const said = {
    connecting: isLate ? ['No answer yet', 'The camera’s server can’t be reached. Check your internet connection.'] : ['Connecting…'],
    error: ['The camera can’t be reached', error],
    live: null,
    offline: ['The camera is offline', 'It hasn’t checked in. Check that it has power and Wi-Fi.'],
    stopped: ['The picture stopped', `The last one came at ${timeOf(lastAt)}. It goes on by itself when the camera answers.`],
    waiting: isLate ? ['No picture yet', 'The camera was asked, but nothing comes. Check that it has power and Wi-Fi.'] : [`Waiting for the ${lastAt ? 'next' : 'first'} picture…`],
  }[phase];
  // Once there was a picture it stays, dimmed, behind what is said about it
  const isDim = !!lastAt && phase !== 'live';

  return (
    <Window Icon={Video} label="Camera" maxKey="CAMERA_MAX_V1" onClose={onClose} title="Camera" width="760px">
      <div className={styles.stage}>
        {/* eslint-disable-next-line @next/next/no-img-element -- its pictures come from memory, several a second */}
        <img alt="What the camera sees" data-dim={isDim} hidden={phase !== 'live' && !isDim} ref={picture} />
        {said && (
          <div className={styles.said} role="status">
            <b>{said[0]}</b>
            {said[1] && <p>{said[1]}</p>}
            {said[1] && (
              <button className={`${ui.btn} ${ui.outline}`} onClick={retry} type="button">
                Try again
              </button>
            )}
          </div>
        )}
      </div>
      <footer className={styles.foot}>
        <span className={styles.state} data-is={phase}>
          <i />
          {STATE[phase]}
        </span>
        {phase === 'live' && (
          <span>
            {pace} {pace === 1 ? 'picture' : 'pictures'} a second
          </span>
        )}
        <span>320 × 240, sent only while this window is open</span>
      </footer>
    </Window>
  );
}
