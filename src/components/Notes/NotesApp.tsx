'use client';
import React from 'react';

import type {NotesPreload} from '@/lib/notes/preload';

import {TaskProvider} from '../Tasks/TaskProvider';
import {BadgeSettingsProvider} from './BadgeSettingsContext';
import NotesLayout from './NotesLayout';
import Skeleton from './shell/Skeleton';
import {useMounted} from './useMedia';

/**
 * The notes page. What to show depends on this browser (its size, the address after #, choices
 * kept in it), so the server sends the loading picture and the browser takes over from there.
 */
const NotesApp = React.memo(function NotesApp({isAdmin, preload, user}: {isAdmin: boolean; preload?: NotesPreload; user: {email: string; name: string}}) {
  if (!useMounted()) return <Skeleton />;
  return (
    <TaskProvider email={user.email}>
      <BadgeSettingsProvider>
        <NotesLayout isAdmin={isAdmin} preload={preload} user={user} />
      </BadgeSettingsProvider>
    </TaskProvider>
  );
});

export default NotesApp;
