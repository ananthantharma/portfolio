'use client';
/* eslint-disable react-memo/require-usememo, @next/next/no-img-element -- pictures come from the site's own storage */
import {CheckSquare, Copy, FileText, MoreHorizontal, Paperclip, Pencil, Smartphone, Trash2, X} from 'lucide-react';
import React, {useState} from 'react';

import {formatBytes} from '../../Tasks/TaskAttachments';
import {type MenuEntry} from '../shell/Menu';
import ui from '../shell/ui.module.css';
import styles from './Remember.module.css';
import {fileUrl, isPicture, type Parked, pieces, type RememberFileDto, whenText} from './store';

export interface RowActions {
  addFiles: (item: Parked, files: File[]) => void;
  change: (item: Parked, text: string | null) => void;
  chooseFiles: (item: Parked) => void;
  copy: (item: Parked) => void;
  edit: (item: Parked) => void;
  makeTask: (item: Parked) => void;
  menu: (e: React.MouseEvent, entries: MenuEntry[]) => void;
  remove: (item: Parked) => void;
  removeFile: (item: Parked, file: RememberFileDto) => void;
  show: (item: Parked, at: number) => void;
}

const LONG = 420;

/** One parked thing: its words, pictures and files, and what can be done with it. */
const ParkedRow = React.memo(function ParkedRow({busy, isEditing, isTouch, item, on}: {busy?: string; isEditing: boolean; isTouch: boolean; item: Parked; on: RowActions}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isOver, setIsOver] = useState(false);
  const pictures = item.files.filter(isPicture);
  const others = item.files.filter(file => !isPicture(file));
  const isLong = item.text.length > LONG || item.text.split('\n').length > 7;
  const isReady = !item.isSaving && !busy;

  const entries: MenuEntry[] = [
    {Icon: CheckSquare, label: 'Make a task', onSelect: () => on.makeTask(item)},
    {Icon: Pencil, label: item.text ? 'Edit' : 'Add words', onSelect: () => on.edit(item)},
    {Icon: Paperclip, label: 'Add files', onSelect: () => on.chooseFiles(item)},
    !!item.text && {Icon: Copy, label: 'Copy the words', onSelect: () => on.copy(item)},
    {kind: 'separator'},
    {Icon: Trash2, danger: true, label: 'Delete', onSelect: () => on.remove(item)},
  ];
  const quick = [
    {Icon: CheckSquare, label: 'Make a task', run: on.makeTask},
    {Icon: Pencil, label: 'Edit', run: on.edit},
    {Icon: Paperclip, label: 'Add files', run: on.chooseFiles},
    {Icon: Trash2, label: 'Delete', run: on.remove},
  ];
  return (
    <li
      className={styles.item}
      data-busy={!!busy}
      data-over={isOver}
      data-saving={!!item.isSaving}
      onContextMenu={e => {
        // On a link, a picture or chosen words, the browser's own menu is the useful one
        if (isReady && !isEditing && !(e.target as Element).closest('a, img') && !window.getSelection()?.toString()) on.menu(e, entries);
      }}
      onDragLeave={() => setIsOver(false)}
      onDragOver={e => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.stopPropagation();
        setIsOver(true);
      }}
      onDrop={e => {
        setIsOver(false);
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        e.stopPropagation();
        on.addFiles(item, Array.from(e.dataTransfer.files));
      }}>
      <div className={styles.what}>
        {isEditing ? (
          <Words isTouch={isTouch} onDone={text => on.change(item, text)} text={item.text} />
        ) : (
          item.text && (
            <p className={styles.words} data-cut={isLong && !isOpen} onDoubleClick={() => isReady && on.edit(item)}>
              {pieces(item.text).map((piece, i) =>
                piece.href ? (
                  <a href={piece.href} key={i} rel="noopener noreferrer" target="_blank">
                    {piece.text}
                  </a>
                ) : (
                  <React.Fragment key={i}>{piece.text}</React.Fragment>
                ),
              )}
            </p>
          )
        )}
        {isLong && !isEditing && (
          <button aria-expanded={isOpen} className={styles.more} onClick={() => setIsOpen(!isOpen)} type="button">
            {isOpen ? 'Show less' : 'Show all'}
          </button>
        )}
        {item.files.length > 0 && (
          <div className={styles.files}>
            {pictures.map((file, i) => (
              <span className={styles.picture} key={file.id}>
                <button onClick={() => on.show(item, i)} type="button">
                  <img alt={file.name} decoding="async" loading="lazy" src={fileUrl(item, file)} />
                </button>
                {isReady && !isTouch && <Take file={file} item={item} on={on} />}
              </span>
            ))}
            {others.map(file => (
              <span className={styles.file} key={file.id}>
                <FileText />
                {item.isSaving ? (
                  <span>{file.name}</span>
                ) : (
                  <a href={fileUrl(item, file)} rel="noopener noreferrer" target="_blank" title={file.name}>
                    {file.name}
                  </a>
                )}
                <small>{formatBytes(file.size)}</small>
                {isReady && <Take file={file} item={item} on={on} />}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className={styles.side}>
        {busy || item.isSaving ? (
          <span role="status">{busy || 'Saving…'}</span>
        ) : (
          <>
            <time dateTime={item.createdAt} title={new Date(item.createdAt).toLocaleString('en-US', {dateStyle: 'medium', timeStyle: 'short'})}>
              {item.clientId && <Smartphone aria-label="From your phone" role="img" />}
              {whenText(item.createdAt)}
            </time>
            {isTouch ? (
              <button aria-label="More for this" className={ui.iconBtn} onClick={e => on.menu(e, entries)} type="button">
                <MoreHorizontal />
              </button>
            ) : (
              !isEditing && (
                <div className={styles.tools}>
                  {quick.map(({Icon, label, run}) => (
                    <button aria-label={label} className={`${ui.iconBtn} ${ui.small}`} data-tip={label} key={label} onClick={() => run(item)} type="button">
                      <Icon />
                    </button>
                  ))}
                </div>
              )
            )}
          </>
        )}
      </div>
    </li>
  );
});

const Take = React.memo(function Take({file, item, on}: {file: RememberFileDto; item: Parked; on: RowActions}) {
  return (
    <button aria-label={`Remove ${file.name}`} className={styles.take} onClick={() => on.removeFile(item, file)} type="button">
      <X />
    </button>
  );
});

/** The words being changed: Enter or leaving the field saves, Esc leaves them as they were. On a phone, Enter is a new line. */
const Words = React.memo(function Words({isTouch, onDone, text}: {isTouch: boolean; onDone: (text: string | null) => void; text: string}) {
  const [value, setValue] = useState(text);
  return (
    <div className={`${styles.grow} ${styles.editing}`} data-text={value}>
      <textarea
        aria-label="Change the words"
        autoFocus
        onBlur={() => onDone(value)}
        onChange={e => setValue(e.target.value)}
        onFocus={e => e.target.setSelectionRange(value.length, value.length)}
        onKeyDown={e => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onDone(null);
          } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && (!isTouch || e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            onDone(value);
          }
        }}
        rows={1}
        value={value}
      />
    </div>
  );
});

export default ParkedRow;
