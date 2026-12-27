'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one note in a window of its own */
import {ExternalLink} from 'lucide-react';
import React, {useCallback, useEffect, useRef, useState} from 'react';

import noteStyles from '@/components/Notes/editor/note.module.css';
import {BOTH_TABS, NoteTitle, SaveProblem} from '@/components/Notes/editor/NoteHeader';
import NoteTabs, {hasTabRow} from '@/components/Notes/editor/NoteTabs';
import {sendNote, useNoteStore} from '@/components/Notes/editor/useNoteStore';
import RichTextEditor, {RichTextEditorProps, RichTextHandle} from '@/components/Notes/RichTextEditor';
import {notify} from '@/components/Notes/shell/feedback';
import SaveStatus from '@/components/Notes/shell/SaveStatus';
import ui from '@/components/Notes/shell/ui.module.css';
import Window, {CloseButton, MaxButton} from '@/components/Notes/shell/Window';
import type {INotePage} from '@/models/NotePage';

import {PageBones} from './bones';
import {notesApi} from './notesApi';
import styles from './TaskPage.module.css';

const NO_TASKS: never[] = [];
const nothing = () => undefined;

function QuickNote({buttons, page}: {buttons: React.ReactNode; page: INotePage}) {
  const pageId = String(page._id);
  const text = useRef<RichTextHandle>(null);
  const {snapshot, store} = useNoteStore(page, text, nothing);
  const [title, setTitle] = useState(page.title || '');
  const [activeKey, setActiveKey] = useState(snapshot.tabs[0].key);
  const tab = snapshot.tabs.find(item => item.key === activeKey) || snapshot.tabs[0];

  const rename = async (next: string) => {
    setTitle(next);
    const {status} = await sendNote(pageId, {title: next}).catch(() => ({status: 0}));
    if (status === 200) return;
    setTitle(title);
    notify('The new name wasn’t saved. Try again.', {tone: 'error'});
  };
  const onChange = useCallback<RichTextEditorProps['onChange']>((html, _delta, _source, _editor, key) => store.write(key, html), [store]);

  return (
    <article aria-label={title || 'Note'} className={noteStyles.note}>
      <header className={noteStyles.head}>
        <NoteTitle isFresh={false} onDone={() => text.current?.focus('start')} onRename={next => void rename(next)} title={title} />
        <SaveStatus state={snapshot.state} />
        {buttons}
      </header>
      {hasTabRow(snapshot.tabs, title) && <NoteTabs activeKey={tab.key} onOpen={setActiveKey} store={store} tabs={snapshot.tabs} tasks={NO_TASKS} />}
      <SaveProblem bothHint={BOTH_TABS} onRetry={() => void store.save()} onSettle={store.settle} snapshot={snapshot} what={snapshot.tabs.find(item => item.key === snapshot.clash?.key)?.title || 'A tab you deleted'} />
      <div>
        <RichTextEditor docKey={tab.key} onChange={onChange} onTyping={store.typing} ref={text} title={title} value={tab.content} />
      </div>
    </article>
  );
}

/** A task's linked note in a window over the tasks. It saves by itself, like it does among your notes. */
export default function NoteQuickEditModal({onClose, pageId}: {onClose: () => void; pageId: string}) {
  const [page, setPage] = useState<INotePage | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const load = useCallback(() => {
    setProblem(null);
    notesApi
      .getPage(pageId)
      .then(data => setPage(data as unknown as INotePage))
      .catch(cause => setProblem(cause instanceof Error ? cause.message : 'The note didn’t load.'));
  }, [pageId]);
  useEffect(load, [load]);

  return (
    <Window height="86vh" label="Note" maxKey="NOTE_WINDOW_MAX" onClose={onClose} width="min(1000px, 82vw)">
      {({close, isMax, toggleMax}) => {
        const buttons = (
          <div className={noteStyles.tools}>
            <a aria-label="Open the full page" className={ui.iconBtn} data-tip="Open the full page" href={`/notes?pageId=${pageId}`} rel="noopener noreferrer" target="_blank">
              <ExternalLink />
            </a>
            <MaxButton isMax={isMax} onToggle={toggleMax} />
            <CloseButton onClose={close} />
          </div>
        );
        if (page) return <QuickNote buttons={buttons} page={page} />;
        return (
          <article className={noteStyles.note}>
            <header className={noteStyles.head}>
              <span style={{flex: 1}} />
              {buttons}
            </header>
            {problem ? (
              <div className={styles.problem} role="alert">
                <p>{problem}</p>
                <button className={`${ui.btn} ${ui.outline}`} onClick={load} type="button">
                  Try again
                </button>
              </div>
            ) : (
              <PageBones />
            )}
          </article>
        );
      }}
    </Window>
  );
}
