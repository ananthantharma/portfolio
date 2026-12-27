'use client';
import React from 'react';

import Window from '../Notes/shell/Window';
import type {NoteContext} from './TaskForm';
import TasksView from './view/TasksView';

interface Props {
  /** Fills the space it is given (the Tasks view of the notes page) instead of floating over the page */
  embedded?: boolean;
  isActive?: boolean;
  note?: NoteContext;
  onAdvanced?: () => void;
  onClose?: () => void;
}

/** The Tasks view, as a part of the page or as a large window over it. */
const TasksWindow = React.memo(function TasksWindow({embedded = false, isActive, note, onAdvanced, onClose}: Props) {
  if (embedded || !onClose) return <TasksView isActive={isActive} isTab note={note} onAdvanced={onAdvanced} />;
  return (
    <Window height="86vh" label="Tasks" maxKey="TASKS_WINDOW_MAX" onClose={onClose} width="86vw">
      {frame => <TasksView frame={frame} note={note} />}
    </Window>
  );
});
export default TasksWindow;
