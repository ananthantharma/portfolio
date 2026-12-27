'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one button on the open note */
import {ChevronDown, Gavel, ListChecks, ListTodo, SendToBack, Siren} from 'lucide-react';
import React, {useState} from 'react';

import {TaskVendor} from '../../Tasks/types';
import styles from '../editor/note.module.css';
import type {RichTextHandle} from '../RichTextEditor';
import {stay, useMenu} from '../shell/Menu';
import ui from '../shell/ui.module.css';
import {sectionItems} from './meetingNotes';
import NoteRecordModal, {NoteRecordRequest} from './NoteRecordModal';
import {htmlToText} from './vendorApi';

interface Props {
  /** Vendors have no Decisions section */
  allowDecisions?: boolean;
  note: {id: string; title: string};
  project: TaskVendor;
  text: React.RefObject<RichTextHandle>;
}

/**
 * Turns the chosen text (or the whole note) of a project's or vendor's note into a task,
 * decision or attention item, or goes through a meeting note's action items and decisions.
 * Every choice opens a filled-in form; nothing is created without confirming.
 */
const ProjectNoteActions = React.memo(function ProjectNoteActions({allowDecisions = true, note, project, text}: Props) {
  const {anchor, menu, open} = useMenu();
  const [request, setRequest] = useState<NoteRecordRequest | null>(null);
  const isOpen = !!anchor;

  const openMenu = (event: React.MouseEvent) => {
    const html = text.current?.getHtml() || '';
    const chosen = text.current?.choose()?.text.trim();
    const source = chosen || htmlToText(html);
    const actions = sectionItems(html, 'Action Items');
    const decisions = allowDecisions ? sectionItems(html, 'Decisions') : [];
    open(
      event,
      [
        {kind: 'heading', label: chosen ? 'From the chosen text' : 'From the whole note'},
        {Icon: ListTodo, label: 'Task…', onSelect: () => setRequest({kind: 'task', text: source})},
        allowDecisions && {Icon: Gavel, label: 'Decision…', onSelect: () => setRequest({kind: 'decision', text: source, title: chosen ? undefined : note.title})},
        {Icon: Siren, label: 'Attention item (risk, issue)…', onSelect: () => setRequest({kind: 'attention', text: source})},
        (actions.length > 0 || decisions.length > 0) && {kind: 'heading', label: 'From its lists'},
        actions.length > 0 && {hint: String(actions.length), Icon: ListChecks, label: 'Tasks from “Action items”…', onSelect: () => setRequest({items: actions, kind: 'review-tasks'})},
        decisions.length > 0 && {hint: String(decisions.length), Icon: Gavel, label: 'Decisions from “Decisions”…', onSelect: () => setRequest({items: decisions, kind: 'review-decisions'})},
      ],
      'Create from this note',
      'end',
    );
  };

  return (
    <>
      <button
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-label="Create from this note"
        className={`${ui.btn} ${styles.tool}`}
        data-tip={isOpen ? undefined : `Make a task${allowDecisions ? ', decision' : ''} or attention item from this note`}
        onClick={openMenu}
        onMouseDown={stay}
        type="button">
        <SendToBack />
        <span>Create</span>
        <ChevronDown className={styles.caret} />
      </button>
      {menu}
      {request && <NoteRecordModal note={note} onClose={() => setRequest(null)} project={project} request={request} />}
    </>
  );
});
export default ProjectNoteActions;
