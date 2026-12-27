'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- part of one form */
import {Paperclip, X} from 'lucide-react';
import React, {useRef} from 'react';

import {fileKind, formatBytes, openUrl} from '../../Tasks/TaskAttachments';
import type {Attachment, Task} from '../../Tasks/types';
import Segments from '../shell/Segments';
import ui from '../shell/ui.module.css';
import type {NewFile} from './files';
import styles from './Form.module.css';
import type {Storage} from './model';

const PLACES: Record<Storage, string> = {blob: 'web link', drive: 'Google Drive', local: ''};

interface Props {
  added: NewFile[];
  isTouch: boolean;
  /** Those it has, without the ones that were taken off */
  kept: Attachment[];
  noun: string;
  onAdd: (files: File[]) => void;
  onRemove: (file: Attachment | NewFile) => void;
  onStorage: (storage: Storage) => void;
  storage: Storage;
  task?: Task;
}

/** The files of a reminder, and where new ones are kept. */
export default function FormFiles({added, isTouch, kept, noun, onAdd, onRemove, onStorage, storage, task}: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const hints: Record<Storage, string> = {
    blob: 'Anyone who has the link can open them.',
    drive: 'They go to the folder Portfolio Task Attachments in your Drive.',
    local: isTouch ? 'Up to 4 MB together.' : 'Up to 4 MB together. Save an Outlook email as .msg, then drop it here.',
  };
  const line = (key: string, {name, size, type}: {name: string; size: number; type: string}, place: string, href: string | null, file: Attachment | NewFile) => {
    const {Icon, label} = fileKind(name, type);
    return (
      <li key={key}>
        <Icon />
        {href ? (
          <a href={href} rel="noreferrer" target="_blank">
            {name}
          </a>
        ) : (
          <span>{name}</span>
        )}
        <small>{[label, formatBytes(size), place].filter(Boolean).join(' · ')}</small>
        <button aria-label={`Remove ${name}`} className={`${ui.iconBtn} ${ui.small}`} data-tip="Remove" onClick={() => onRemove(file)} type="button">
          <X />
        </button>
      </li>
    );
  };
  return (
    <div className={styles.files}>
      {kept.length + added.length > 0 && (
        <ul>
          {kept.map((file, i) => line(file._id || `${file.name}-${i}`, file, PLACES[file.storageType || 'local'], task ? openUrl(file, task.attachments?.indexOf(file) ?? i, task._id) : null, file))}
          {added.map(each => line(each.id, each.file, PLACES[each.where] || 'new', null, each))}
        </ul>
      )}
      <div>
        <button className={`${ui.btn} ${ui.outline}`} onClick={() => picker.current?.click()} type="button">
          <Paperclip /> Add files
        </button>
        <Segments
          className={styles.where}
          label="Keep new files"
          onChange={onStorage}
          options={[
            {id: 'local', label: `With the ${noun}`},
            {id: 'drive', label: 'Drive'},
            {id: 'blob', label: 'Web link'},
          ]}
          value={storage}
        />
      </div>
      <p>{hints[storage]}</p>
      <input
        accept=".msg,.eml,*/*"
        hidden
        multiple
        onChange={e => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          onAdd(files);
        }}
        ref={picker}
        type="file"
      />
    </div>
  );
}
