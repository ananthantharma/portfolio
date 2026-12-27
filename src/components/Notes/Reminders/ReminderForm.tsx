'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one form */
import {FileText, Trash2, X} from 'lucide-react';
import React, {forwardRef, useEffect, useImperativeHandle, useRef, useState} from 'react';

import {readPaste} from '@/lib/pasted';

import AutoGrowText from '../../Tasks/AutoGrowText';
import type {Attachment, Task} from '../../Tasks/types';
import {askFirst} from '../shell/feedback';
import lib from '../shell/library.module.css';
import Segments from '../shell/Segments';
import ui from '../shell/ui.module.css';
import {usePasteAnywhere} from '../shell/Window';
import {useMedia} from '../useMedia';
import {type Draft, fieldsOf, patchOf, tidy} from './draft';
import {create, MOST, type NewFile, newFile, saveFiles, type Sent, upload} from './files';
import styles from './Form.module.css';
import FormFiles from './FormFiles';
import {CATEGORIES, categoryLabel, noteOf, PRIORITIES, type Storage} from './model';
import Steps, {withNext} from './Steps';
import {type Patch, wordsOf} from './useActions';
import {useView} from './useView';

export interface FormHandle {
  addFiles: (files: File[]) => void;
  /** Asks first when something would be lost */
  leave: () => Promise<boolean>;
}
export interface FormProps {
  className?: string;
  /** Dropped before it was open */
  files?: File[];
  /** It was filled in by something else: worth saving, and worth a look first */
  isFilled?: boolean;
  /** What the page calls one of them */
  noun?: 'reminder' | 'task';
  onClose: () => void;
  onDelete?: (task: Task) => void;
  onOpenNote?: (task: Task) => void;
  /** It is saved, and the form can go */
  onSaved: (task: Task) => void;
  /** Saves what was changed of one there is. Throws when that fails; the form stays open then. */
  save?: (task: Task, patch: Patch) => Promise<unknown>;
  start: Draft;
  /** Left out: a new one */
  task?: Task;
}
export const headingOf = ({noun = 'reminder', task}: Pick<FormProps, 'noun' | 'task'>) => `${task ? 'Edit' : 'New'} ${noun}`;

const NO_FILES: Attachment[] = [];
/** Outlook hands over its emails as items, and not always as files. */
export const filesOf = (data: DataTransfer) => {
  const files = Array.from(data.files);
  return files.length ? files : Array.from(data.items).flatMap(item => (item.kind === 'file' && item.getAsFile()) || []);
};
const names = (files: File[]) => files.map(file => `“${file.name}”`).join(', ');
/** Those that can be added, and those that don't fit in the reminder any more. */
function sortOut(some: File[], where: Storage, added: NewFile[]) {
  let used = added.reduce((sum, each) => sum + (each.where === 'local' ? each.file.size : 0), 0);
  const [fine, tooBig]: [NewFile[], File[]] = [[], []];
  some.forEach(file => {
    if (where === 'local' && used + file.size > MOST) return tooBig.push(file);
    if (where === 'local') used += file.size;
    return fine.push(newFile(file, where));
  });
  return {fine, tooBig};
}

/** The form for a new reminder, or to change one. */
const ReminderForm = forwardRef<FormHandle, FormProps>(function ReminderForm(props, ref) {
  const {className = '', files, isFilled = false, noun = 'reminder', onClose, onDelete, onOpenNote, onSaved, save, task} = props;
  // As it was when it opened, whatever happens around it
  const [start] = useState(props.start);
  const [{storage}, setView] = useView();
  const [draft, setDraft] = useState(start);
  const [next, setNext] = useState('');
  const before = task?.attachments || NO_FILES;
  const [kept, setKept] = useState(before);
  const [dropped] = useState(() => sortOut(files || [], storage, []));
  const [added, setAdded] = useState(dropped.fine);
  const [tooBig, setTooBig] = useState(dropped.tooBig);
  const [doing, setDoing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isTold, setIsTold] = useState(false);
  const [isOver, setIsOver] = useState(false);
  const isTouch = useMedia('(pointer: coarse)');
  const title = useRef<HTMLDivElement>(null);
  const due = useRef<HTMLInputElement>(null);
  const sent = useRef<Sent>(new Map());
  const focusTitle = () => title.current?.querySelector('textarea')?.focus({preventScroll: true});
  // What is typed while it is being saved would be lost with the form
  const change = (with_: Partial<Draft>) => !doing && setDraft(now => ({...now, ...with_}));

  const addFiles = (some: File[], where: Storage = storage) => {
    if (doing) return;
    const sorted = sortOut(some, where, added);
    setTooBig(sorted.tooBig);
    setAdded(now => [...now, ...sorted.fine]);
  };
  useEffect(() => {
    if (!isTouch) focusTitle();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as it opens
  }, []);
  usePasteAnywhere(e => {
    const pasted = readPaste(e.clipboardData).files;
    if (!pasted.length) return;
    e.preventDefault();
    addFiles(pasted);
  });

  const isChanged = isFilled || !!next.trim() || !!added.length || kept !== before || JSON.stringify(draft) !== JSON.stringify(start);
  const leave = async () => {
    if (doing) return false;
    const isSure =
      !isChanged ||
      (await askFirst({body: task ? 'What you changed here isn’t saved.' : 'It isn’t saved yet.', confirmLabel: task ? 'Discard the changes' : 'Discard it', danger: true, title: task ? 'Leave without saving?' : `Leave the new ${noun}?`}));
    if (isSure) onClose();
    return isSure;
  };
  useImperativeHandle(ref, () => ({addFiles, leave}));

  const submit = async () => {
    if (doing) return;
    // Also the step that was typed but not added yet
    const whole = tidy({...draft, steps: withNext(draft.steps, next)});
    if (!whole.title) {
      setIsTold(true);
      return focusTitle();
    }
    if (due.current?.validity.badInput) {
      setError('The due date isn’t complete.');
      return due.current.focus();
    }
    setDoing('Saving…');
    setError(null);
    try {
      await upload(added, sent.current, ({file}) => setDoing(`Uploading ${file.name}…`));
      setDoing('Saving…');
      if (!task) return onSaved(await create(fieldsOf(whole), added, sent.current));
      const patch = patchOf(whole, start);
      if (Object.keys(patch).length) await save?.(task, patch);
      if (added.length || kept !== before) await saveFiles(task, kept, added, sent.current);
      onSaved(task);
    } catch (cause) {
      setError(wordsOf(cause));
      setDoing(null);
    }
  };
  const {category, day, notes, priority, steps} = draft;
  const note = task && noteOf(task);
  const isMissing = isTold && !draft.title.trim();
  const heading = headingOf(props);

  return (
    <form
      aria-label={heading}
      className={`${lib.pane} ${styles.form} ${className}`}
      noValidate
      onDragLeave={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsOver(false);
      }}
      onDragOver={e => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setIsOver(true);
      }}
      onDrop={e => {
        setIsOver(false);
        const some = filesOf(e.dataTransfer);
        if (!some.length) return;
        e.preventDefault();
        e.stopPropagation();
        addFiles(some);
      }}
      onKeyDown={e => {
        if (e.key !== 'Enter' || (!e.ctrlKey && !e.metaKey)) return;
        e.preventDefault();
        void submit();
      }}
      onSubmit={e => {
        e.preventDefault();
        e.stopPropagation();
        void submit();
      }}>
      <header>
        <h3>{heading}</h3>
        <button aria-label="Close this" className={ui.iconBtn} data-tip="Close" data-tip-keys="Esc" onClick={() => void leave()} type="button">
          <X />
        </button>
      </header>
      <div className={lib.fields}>
        {isFilled && <p className={styles.hint}>AI filled this in. Check it before you save.</p>}
        <div className={lib.labelled} ref={title}>
          <span>
            {noun === 'task' ? 'Task' : 'Reminder'}
            {isMissing && <small className={styles.needed}>Needed</small>}
          </span>
          <AutoGrowText
            aria-invalid={isMissing}
            aria-label={noun === 'task' ? 'Task' : 'Reminder'}
            className={ui.field}
            onChange={e => change({title: e.target.value})}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.nativeEvent.isComposing) void submit();
            }}
            value={draft.title}
          />
        </div>
        <div className={lib.labelled}>
          <span>Priority</span>
          <Segments className={styles.wide} label="Priority" onChange={value => change({priority: value})} options={PRIORITIES} value={priority} />
        </div>
        <div className={lib.two}>
          <div className={lib.labelled}>
            <span>
              Due date
              {day && (
                <button onClick={() => change({day: ''})} type="button">
                  No date
                </button>
              )}
            </span>
            <input aria-label="Due date" className={ui.field} onChange={e => change({day: e.target.value})} ref={due} type="date" value={day} />
          </div>
          <label>
            <span>Category</span>
            <select className={ui.field} onChange={e => change({category: e.target.value})} value={category}>
              <option value="">None</option>
              {[...CATEGORIES, ...(start.category && !CATEGORIES.includes(start.category) ? [start.category] : [])].map(each => (
                <option key={each} value={each}>
                  {categoryLabel(each)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          <span>Notes</span>
          <textarea className={ui.field} onChange={e => change({notes: e.target.value})} rows={4} value={notes} />
        </label>
        <div className={lib.labelled}>
          <span>Steps</span>
          <div className={styles.steps}>
            <Steps addLabel="Add a step" isDraft label={`Steps of the ${noun}`} next={next} onChange={list => change({steps: list})} onNext={text => !doing && setNext(text)} steps={steps} />
          </div>
        </div>
        <div className={lib.labelled}>
          <span>Files</span>
          <FormFiles
            added={added}
            isTouch={isTouch}
            kept={kept}
            noun={noun}
            onAdd={some => addFiles(some)}
            onRemove={file => {
              if (doing) return;
              if ('file' in file) setAdded(now => now.filter(each => each !== file));
              else setKept(now => now.filter(each => each !== file));
            }}
            onStorage={where => setView({storage: where})}
            storage={storage}
            task={task}
          />
        </div>
        {task && note && (
          <p className={styles.from}>
            <FileText /> From the note{' '}
            {onOpenNote ? (
              <button onClick={() => onOpenNote(task)} type="button">
                {note.title}
              </button>
            ) : (
              <b>{note.title}</b>
            )}
          </p>
        )}
      </div>
      {(error || tooBig.length > 0) && (
        <div className={styles.wrong} role="alert">
          {error && <p>{error}</p>}
          {tooBig.length > 0 && (
            <>
              <p>
                {names(tooBig)} {tooBig.length === 1 ? 'doesn’t' : 'don’t'} fit: a {noun} can hold 4 MB of files. Google Drive takes bigger ones.
              </p>
              <button className={ui.btn} onClick={() => addFiles(tooBig, 'drive')} type="button">
                Put {tooBig.length === 1 ? 'it' : 'them'} in Google Drive
              </button>
            </>
          )}
        </div>
      )}
      <footer>
        {task && onDelete && (
          <button aria-label="Delete" className={ui.iconBtn} data-tip="Delete" onClick={() => onDelete(task)} type="button">
            <Trash2 />
          </button>
        )}
        <span className={styles.doing}>{doing !== 'Saving…' && doing}</span>
        <button className={ui.btn} onClick={() => void leave()} type="button">
          Cancel
        </button>
        <button className={`${ui.btn} ${ui.primary}`} data-tip={`Save the ${noun}`} data-tip-keys="Ctrl Enter" disabled={!!doing} type="submit">
          {doing ? 'Saving…' : 'Save'}
        </button>
      </footer>
      {isOver && <div className={lib.drop}>Drop to add the files</div>}
    </form>
  );
});
export default ReminderForm;
