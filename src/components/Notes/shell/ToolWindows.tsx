'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- lazy windows, open one at a time */
import axios from 'axios';
import dynamic from 'next/dynamic';
import {useRouter} from 'next/navigation';
import {useSession} from 'next-auth/react';
import React, {forwardRef, useCallback, useImperativeHandle, useMemo, useState} from 'react';

import type {INotePage} from '@/models/NotePage';

import type {ToolId} from './tools';

// Each window downloads the first time it is opened (keeps the notes page quick to load)
const AssignWorkWindow = dynamic(() => import('../AssignWorkWindow'), {ssr: false});
const AudioRecorderModal = dynamic(() => import('../AudioRecorderModal'), {ssr: false});
const BadgeSettingsModal = dynamic(() => import('../BadgeSettingsModal').then(m => m.BadgeSettingsModal), {ssr: false});
const BookmarksWindow = dynamic(() => import('../Bookmarks/BookmarksWindow'), {ssr: false});
const CameraModal = dynamic(() => import('../CameraModal'), {ssr: false});
const ContactsWindow = dynamic(() => import('../Contacts/ContactsWindow'), {ssr: false});
const ContractReview = dynamic(() => import('../ai/ContractReview'), {ssr: false});
const DocumentAssessment = dynamic(() => import('../ai/DocumentAssessment'), {ssr: false});
const ExecutiveEmail = dynamic(() => import('../ai/ExecutiveEmail'), {ssr: false});
const FlaggedItemsModal = dynamic(() => import('../FlaggedItemsModal'), {ssr: false});
const GoogleCalendarModal = dynamic(() => import('../GoogleCalendarModal'), {ssr: false});
const GoogleDriveModal = dynamic(() => import('../GoogleDriveModal'), {ssr: false});
const Humanizer = dynamic(() => import('../ai/Humanizer'), {ssr: false});
const ImageToText = dynamic(() => import('../ai/ImageToText'), {ssr: false});
const OrgChartLauncher = dynamic(() => import('../OrgChart/OrgChartLauncher'), {ssr: false});
const PromptLibraryModal = dynamic(() => import('../../PromptLibrary/PromptLibraryModal'), {ssr: false});
const RememberWindow = dynamic(() => import('../Remember/RememberWindow'), {ssr: false});
const Rewrite = dynamic(() => import('../ai/Rewrite'), {ssr: false});
const ScrollCaptureLibrary = dynamic(() => import('../ScrollCaptureLibrary'), {ssr: false});
const ScrollCaptureModal = dynamic(() => import('../ScrollCaptureModal'), {ssr: false});
const StyleRefiner = dynamic(() => import('../ai/StyleRefiner'), {ssr: false});
const ToDoListModal = dynamic(() => import('../ToDoListModal'), {ssr: false});
const TruthTeller = dynamic(() => import('../ai/TruthTeller'), {ssr: false});
const UnifiedAIChatModal = dynamic(() => import('../UnifiedAIChatModal'), {ssr: false});

export type WindowId = ToolId | 'settings';
export interface ToolWindowsHandle {
  open: (id: WindowId) => void;
  toggle: (id: WindowId) => void;
}

const fetchFlagged = async () => (await axios.get('/api/notes/pages?isFlagged=true&summary=titles')).data.data as INotePage[];
const fetchImportant = async () => (await axios.get('/api/notes/pages?isImportant=true&summary=titles')).data.data as INotePage[];

/**
 * Holds every tool window. It keeps its own state, so opening or closing a tool doesn't redraw
 * the notes behind it. The page opens tools through the ref: `windows.current.open('bookmarks')`.
 */
const ToolWindows = React.memo(
  forwardRef<ToolWindowsHandle, {isAdmin: boolean; onOpenNote: (note: INotePage, tabId?: string) => void; onOpenSection: (sectionId: string, notebookId?: string) => void}>(
    function ToolWindows({isAdmin, onOpenNote, onOpenSection}, ref) {
      const router = useRouter();
      const {data: session} = useSession();
      const permissions = session?.user as {googleApiEnabled?: boolean; openAiApiEnabled?: boolean} | undefined;
      // A window has a key here from its first opening on, so it keeps what was typed when closed
      const [windows, setWindows] = useState<Partial<Record<WindowId, boolean>>>({});
      const set = useCallback((id: WindowId, open: boolean) => setWindows(prev => ({...prev, [id]: open})), []);

      const open = useCallback(
        (id: WindowId) => {
          if (id === 'process-flow') window.open('/process-flow', '_blank', 'noopener');
          else if (id === 'contract-v2') router.push('/notes/contract-review');
          else set(id, true);
        },
        [router, set],
      );
      const toggle = useCallback((id: WindowId) => setWindows(prev => ({...prev, [id]: !prev[id]})), []);
      useImperativeHandle(ref, () => ({open, toggle}), [open, toggle]);

      const close = useMemo(() => {
        const closers: Partial<Record<WindowId, () => void>> = {};
        return (id: WindowId) => (closers[id] = closers[id] || (() => set(id, false)));
      }, [set]);
      const openNote = useCallback(
        (note: INotePage | null | undefined, tabId?: string) => {
          if (!note) return;
          setWindows(prev => ({...prev, flagged: false, important: false, reminders: false}));
          onOpenNote(note, tabId);
        },
        [onOpenNote],
      );

      const used = (id: WindowId) => id in windows;
      const shown = (id: WindowId) => !!windows[id];
      return (
        <>
          {used('reminders') && (
            <ToDoListModal isDirectCreateOpen={false} isOpen={shown('reminders')} onClose={close('reminders')} onCloseDirectCreate={close('reminders')} onNavigate={openNote} />
          )}
          {used('contacts') && <ContactsWindow isOpen={shown('contacts')} onClose={close('contacts')} />}
          {used('bookmarks') && <BookmarksWindow isOpen={shown('bookmarks')} onClose={close('bookmarks')} />}
          {used('remember') && <RememberWindow isOpen={shown('remember')} onClose={close('remember')} />}
          {used('rewrite') && <Rewrite isOpen={shown('rewrite')} onClose={close('rewrite')} />}
          {used('image-text') && <ImageToText isOpen={shown('image-text')} onClose={close('image-text')} />}
          {used('assessment') && <DocumentAssessment isOpen={shown('assessment')} onClose={close('assessment')} />}
          {used('assistant') && (
            <UnifiedAIChatModal
              geminiApiKey={permissions?.googleApiEnabled ? 'GEMINI_SCOPED' : null}
              isOpen={shown('assistant')}
              onClose={close('assistant')}
              openaiApiKey={permissions?.openAiApiEnabled ? 'MANAGED' : null}
            />
          )}
          {used('flagged') && (
            <FlaggedItemsModal fetchItems={fetchFlagged} icon="flag" isOpen={shown('flagged')} onClose={close('flagged')} onSelectTask={note => openNote(note)} title="Flagged notes" />
          )}
          {used('important') && (
            <FlaggedItemsModal fetchItems={fetchImportant} icon="important" isOpen={shown('important')} onClose={close('important')} onSelectTask={note => openNote(note)} title="Important notes" />
          )}
          {used('executive') && <ExecutiveEmail isOpen={shown('executive')} onClose={close('executive')} />}
          {used('refiner') && <StyleRefiner isOpen={shown('refiner')} onClose={close('refiner')} />}
          {used('contract') && <ContractReview isOpen={shown('contract')} onClose={close('contract')} />}
          {used('humanizer') && <Humanizer isOpen={shown('humanizer')} onClose={close('humanizer')} />}
          {used('truth') && <TruthTeller isOpen={shown('truth')} onClose={close('truth')} />}
          {used('calendar') && <GoogleCalendarModal isOpen={shown('calendar')} onClose={close('calendar')} />}
          {used('drive') && <GoogleDriveModal isOpen={shown('drive')} onClose={close('drive')} />}
          {used('settings') && <BadgeSettingsModal isOpen={shown('settings')} onClose={close('settings')} />}
          {/* Stays mounted after its first opening: a running recording shows as a small pill while minimized */}
          {used('record') && <AudioRecorderModal isOpen={shown('record')} onClose={close('record')} onOpen={() => set('record', true)} />}

          {/* These start fresh each time they are opened */}
          {isAdmin && shown('camera') && <CameraModal onClose={close('camera')} />}
          {shown('assign') && <AssignWorkWindow onClose={close('assign')} />}
          {shown('org-chart') && <OrgChartLauncher onClose={close('org-chart')} onOpenSection={onOpenSection} />}
          {shown('prompts') && <PromptLibraryModal onClose={close('prompts')} />}
          {shown('scroll-capture') && (
            <ScrollCaptureModal
              isOpen
              onClose={close('scroll-capture')}
              onOpenLibrary={() => setWindows(prev => ({...prev, 'scroll-capture': false, captures: true}))}
            />
          )}
          {shown('captures') && (
            <ScrollCaptureLibrary isOpen onClose={close('captures')} onNewCapture={() => setWindows(prev => ({...prev, 'scroll-capture': true, captures: false}))} />
          )}
        </>
      );
    },
  ),
);

export default ToolWindows;
