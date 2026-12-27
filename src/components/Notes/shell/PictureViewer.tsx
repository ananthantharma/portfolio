'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo, @next/next/no-img-element -- one picture at a time, from the site itself or this computer */
import {ChevronLeft, ChevronRight, ExternalLink, X} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

import {useLayer} from './backCloses';
import styles from './PictureViewer.module.css';

export interface ShownPicture {
  /** Where it opens in a tab of its own; the picture itself, if left out */
  href?: string;
  name: string;
  /** More about it: its size, where it is from */
  note?: string;
  /** Empty while it is on its way */
  src?: string;
}

interface Props {
  /** Buttons beside "Open in a new tab" */
  actions?: React.ReactNode;
  at: number;
  onAt: (at: number) => void;
  onClose: () => void;
  pictures: ShownPicture[];
}

/** Pictures over the whole screen: arrows go through them, a click shows one at its full size, Esc closes. */
export default function PictureViewer({actions, at, onAt, onClose, pictures}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [isFull, setIsFull] = useState(false);
  const picture = pictures[at];
  useLayer(onClose);

  // Shown as a modal, the browser keeps the keyboard inside and gives it back afterwards
  useEffect(() => {
    const el = dialog.current;
    if (!el?.open) el?.showModal();
    return () => el?.close();
  }, []);
  useEffect(() => setIsFull(false), [at]);

  if (!picture) return null;
  const go = (by: number) => {
    if (pictures.length > 1) onAt((at + by + pictures.length) % pictures.length);
  };
  return createPortal(
    <dialog
      aria-label={`Picture: ${picture.name}`}
      className={styles.viewer}
      onCancel={e => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={e => {
        if (e.key === 'ArrowRight') go(1);
        else if (e.key === 'ArrowLeft') go(-1);
        else return;
        e.preventDefault();
      }}
      ref={dialog}>
      <header>
        <p>
          {picture.name}
          <small>{[pictures.length > 1 && `${at + 1} of ${pictures.length}`, picture.note].filter(Boolean).join(', ')}</small>
        </p>
        {actions}
        {picture.src && (
          <a aria-label="Open in a new tab" href={picture.href || picture.src} rel="noopener noreferrer" target="_blank" title="Open in a new tab">
            <ExternalLink />
          </a>
        )}
        <button aria-label="Close" onClick={onClose} title="Close" type="button">
          <X />
        </button>
      </header>
      <div
        className={styles.stage}
        data-full={isFull}
        onClick={e => {
          if (e.target === e.currentTarget) onClose();
        }}>
        {picture.src ? <img alt={picture.name} key={picture.src} onClick={() => setIsFull(!isFull)} src={picture.src} title={isFull ? 'Fit to the screen' : 'Show at full size'} /> : <p role="status">Loading the picture…</p>}
      </div>
      {pictures.length > 1 && (
        <>
          <button aria-label="Previous picture" className={styles.before} onClick={() => go(-1)} type="button">
            <ChevronLeft />
          </button>
          <button aria-label="Next picture" className={styles.after} onClick={() => go(1)} type="button">
            <ChevronRight />
          </button>
        </>
      )}
    </dialog>,
    document.body,
  );
}
