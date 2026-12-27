/* eslint-disable react-memo/require-memo, react-memo/require-usememo */
'use client';

import {ExternalLink, FileText, Link2, Plus, X} from 'lucide-react';
import React, {useContext, useState} from 'react';

import NoteLinkModal from './NoteLinkModal';
import NoteQuickEditModal from './NoteQuickEditModal';
import {Task} from './types';
import {OpenWorkspaceNoteContext} from './WorkspaceNavigation';

interface LinkedNoteSectionProps {
  task: Task;
  onPatch: (id: string, patch: Record<string, unknown>) => void;
}

/** "Linked note" property — create/link a NotePage to a task, open it, or quick-edit it inline. */
export default function LinkedNoteSection({task, onPatch}: LinkedNoteSectionProps) {
  const openWorkspaceNote = useContext(OpenWorkspaceNoteContext);
  const [linkMode, setLinkMode] = useState<'search' | 'create' | null>(null);
  const [quickEditPageId, setQuickEditPageId] = useState<string | null>(null);

  const linkedPage = task.sourcePageId && typeof task.sourcePageId === 'object' ? task.sourcePageId : null;
  const linkedPageId = linkedPage ? linkedPage._id : typeof task.sourcePageId === 'string' ? task.sourcePageId : null;

  const handleLinked = (page: {_id: string; title: string}) => {
    onPatch(task._id, {sourcePageId: page._id});
    setLinkMode(null);
    setQuickEditPageId(page._id); // jump straight into quick-edit so they can start writing
  };

  const unlink = () => onPatch(task._id, {sourcePageId: null});

  return (
    <div className="mt-5">
      <div className="flex items-center gap-2">
        <FileText className="h-3.5 w-3.5 text-slate-400" />
        <h4 className="text-[12.5px] font-semibold text-slate-600 dark:text-slate-300">Linked note</h4>
      </div>

      {linkedPage ? (
        <div className="mt-2 flex items-center gap-1.5 rounded-xl bg-n-accent-soft px-3 py-2 text-[12.5px] text-n-active-ink dark:bg-emerald-500/10 dark:text-emerald-300">
          <FileText className="h-4 w-4 shrink-0" />
          <button
            className="min-w-0 flex-1 truncate text-left font-semibold hover:underline"
            onClick={() => setQuickEditPageId(linkedPage._id)}
            title="Quick view & edit">
            {linkedPage.title}
          </button>
          {task.tabName && <span className="shrink-0 opacity-80">· {task.tabName}</span>}
          <a
            className="shrink-0 rounded-lg p-1 hover:bg-n-active dark:hover:bg-emerald-500/20"
            href={`/notes?pageId=${linkedPage._id}`}
            onClick={event => {
              if (openWorkspaceNote && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
                event.preventDefault();
                openWorkspaceNote(linkedPage._id);
              }
            }}
            rel="noopener noreferrer"
            target={openWorkspaceNote ? undefined : '_blank'}
            title="Open full note">
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <button
            aria-label="Unlink note"
            className="shrink-0 rounded-lg p-1 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
            onClick={unlink}
            title="Unlink note"
            type="button">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : linkedPageId ? (
        <div className="mt-2 flex items-center gap-2 rounded-xl bg-n-accent-soft px-3 py-2 text-[12.5px] text-n-active-ink dark:bg-emerald-500/10 dark:text-emerald-300">
          <FileText className="h-4 w-4 shrink-0 animate-pulse" />
          Linking note…
        </div>
      ) : (
        <div className="mt-2 flex gap-2">
          <button
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-[12.5px] font-medium text-slate-600 transition-colors hover:border-n-accent hover:text-n-accent dark:border-slate-600 dark:text-slate-400"
            onClick={() => setLinkMode('search')}>
            <Link2 className="h-3.5 w-3.5" /> Link note
          </button>
          <button
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-[12.5px] font-medium text-slate-600 transition-colors hover:border-n-accent hover:text-n-accent dark:border-slate-600 dark:text-slate-400"
            onClick={() => setLinkMode('create')}>
            <Plus className="h-3.5 w-3.5" /> New note
          </button>
        </div>
      )}

      {linkMode && (
        <NoteLinkModal
          initialMode={linkMode}
          onClose={() => setLinkMode(null)}
          onLinked={handleLinked}
          taskTitle={task.title}
        />
      )}
      {quickEditPageId && <NoteQuickEditModal onClose={() => setQuickEditPageId(null)} pageId={quickEditPageId} />}
    </div>
  );
}
