'use client';
import React, {startTransition, useEffect, useState} from 'react';

import {type Arrived, arrivedIn, type NotesPreload, sentPart} from '@/lib/notes/preload';

import {takeTaskLists} from '../Tasks/TaskExtras';
import {TaskProvider} from '../Tasks/TaskProvider';
import {BadgeSettingsProvider} from './BadgeSettingsContext';
import NotesLayout from './NotesLayout';
import {takeNoteStats} from './openTasks';
import Skeleton from './shell/Skeleton';
import {useMounted} from './useMedia';
import {isUsed} from './useNotes';

/** Drawing the page once, whole, is quicker than drawing it empty first. But nobody waits longer than this for it (ms). */
const PATIENCE = 250;
const NOTHING: Arrived = {};

/**
 * The notes page. What to show depends on this browser (its size, the address after #, choices
 * kept in it), so the server sends the loading picture and the browser takes over from there.
 */
const NotesApp = React.memo(function NotesApp({isAdmin, preload, user}: {isAdmin: boolean; preload: NotesPreload; user: {email: string; name: string}}) {
  // Going back in the browser can show the same page load again: what it brought is old by then
  const [early] = useState(() => (isUsed(preload) ? undefined : preload));
  const [arrived, setArrived] = useState(early ? null : NOTHING);
  useEffect(() => {
    if (!early) return undefined;
    let isCurrent = true;
    void arrivedIn(early, PATIENCE).then(found => {
      if (!isCurrent) return;
      const {groups, links, staff, taskCategories} = {
        groups: sentPart(early, found, 'groups'),
        links: sentPart(early, found, 'links'),
        staff: sentPart(early, found, 'staff'),
        taskCategories: sentPart(early, found, 'taskCategories'),
      };
      takeTaskLists({categories: taskCategories, groups, staff, vendors: links});
      takeNoteStats(sentPart(early, found, 'stats'));
      startTransition(() => setArrived(found));
    });
    return () => {
      isCurrent = false;
    };
  }, [early]);
  if (!useMounted() || !arrived) return <Skeleton />;
  return (
    <TaskProvider early={sentPart(early, arrived, 'tasks')} email={user.email}>
      <BadgeSettingsProvider early={sentPart(early, arrived, 'badges')}>
        <NotesLayout arrived={arrived} isAdmin={isAdmin} preload={early} user={user} />
      </BadgeSettingsProvider>
    </TaskProvider>
  );
});

export default NotesApp;
