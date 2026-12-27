'use client';
/* eslint-disable react-memo/require-memo -- one small button */
import {Pin} from 'lucide-react';
import React from 'react';

import ui from '../shell/ui.module.css';
import styles from './page.module.css';

/** Keeps something at the top of its list and on the overview. */
export default function PinButton({className = '', label, onToggle, pinned, tip = 'Pin to the overview'}: {className?: string; label: string; onToggle: () => void; pinned: boolean; tip?: string}) {
  return (
    <button
      aria-label={`${pinned ? 'Unpin' : 'Pin'} ${label}`}
      aria-pressed={pinned}
      className={`${ui.iconBtn} ${pinned ? styles.pinned : ''} ${className}`}
      data-tip={pinned ? 'Unpin' : tip}
      onClick={onToggle}
      type="button">
      <Pin />
    </button>
  );
}
