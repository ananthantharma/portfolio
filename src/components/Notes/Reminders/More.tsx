'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- there only for the lines that are unfolded */
import React, {useState} from 'react';

import {fileKind, formatBytes, openUrl} from '../../Tasks/TaskAttachments';
import type {Task} from '../../Tasks/types';
import type {On} from './menus';
import styles from './More.module.css';
import Steps from './Steps';

/** Steps that were typed but not added: still there when it is unfolded again */
const unsent = new Map<string, string>();

const LINK = /(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])/g;
const withLinks = (text: string) =>
  text.split(LINK).map((part, i) =>
    i % 2 ? (
      <a href={part} key={i} rel="noreferrer" target="_blank">
        {part}
      </a>
    ) : (
      part
    ),
  );
const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/** What doesn't fit on a line: the steps, the notes and the files. */
export default function More({on, task}: {on: On; task: Task}) {
  const [next, setNext] = useState(() => unsent.get(task._id) || '');
  const files = task.attachments || [];
  const notes = task.notes?.trim();
  const steps = (
    <Steps
      addLabel={`Add a step to ${task.title}`}
      key="steps"
      label={`Steps of ${task.title}`}
      next={next}
      onChange={subtasks => on.set(task, {subtasks})}
      onNext={text => {
        setNext(text);
        if (text) unsent.set(task._id, text);
        else unsent.delete(task._id);
      }}
      steps={task.subtasks || []}
    />
  );
  const rest = (notes || files.length > 0) && (
    <div className={styles.rest} key="rest">
      {notes && <p>{withLinks(notes)}</p>}
      {files.length > 0 && (
        <div className={styles.files}>
          {files.map((file, i) => {
            const {Icon, label} = fileKind(file.name, file.type);
            return (
              <a data-tip={[label, formatBytes(file.size), file.storageType === 'drive' ? 'Google Drive' : ''].filter(Boolean).join(' · ')} href={openUrl(file, i, task._id)} key={file._id || `${file.name}-${i}`} rel="noreferrer" target="_blank">
                <Icon /> <span>{file.name}</span>
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
  // With steps, those come first and the notes beside them; without, the notes are what it is opened for
  const hasSteps = !!task.subtasks?.length;
  return (
    // Typing or choosing text in here doesn't drag the card
    <div className={styles.more} data-has={hasSteps && rest ? 'both' : 'one'} onMouseDown={stop} onTouchStart={stop}>
      {hasSteps ? [steps, rest] : [rest, steps]}
    </div>
  );
}
