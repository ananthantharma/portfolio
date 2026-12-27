'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- lazy windows, open one at a time */
import {useRouter} from 'next/navigation';
import {useSession} from 'next-auth/react';
import React, {forwardRef, useCallback, useImperativeHandle, useMemo, useState} from 'react';

import {server} from '@/lib/notes/server';
import type {INotePage} from '@/models/NotePage';

import RecordKey from '../Record/RecordKey';
import lazyPart from './lazyPart';
import type {ToolId} from './tools';

// Each window downloads the first time it is opened (keeps the notes page quick to load)
const AssignWorkWindow = lazyPart(() => import('../AssignWorkWindow'));
const AssistantWindow = lazyPart(() => import('../Assistant/AssistantWindow'));
const BadgeSettingsWindow = lazyPart(() => import('../Settings/BadgeSettingsWindow'));
const BookmarksWindow = lazyPart(() => import('../Bookmarks/BookmarksWindow'));
const CameraWindow = lazyPart(() => import('../Camera/CameraWindow'));
const CapturesWindow = lazyPart(() => import('../Captures/CapturesWindow'));
const ContactsWindow = lazyPart(() => import('../Contacts/ContactsWindow'));
const ContractReview = lazyPart(() => import('../ai/ContractReview'));
const DocumentAssessment = lazyPart(() => import('../ai/DocumentAssessment'));
const CalendarWindow = lazyPart(() => import('../Calendar/CalendarWindow'));
const DriveWindow = lazyPart(() => import('../Drive/DriveWindow'));
const ExecutiveEmail = lazyPart(() => import('../ai/ExecutiveEmail'));
const Humanizer = lazyPart(() => import('../ai/Humanizer'));
const ImageToText = lazyPart(() => import('../ai/ImageToText'));
const MarkedWindow = lazyPart(() => import('../Marked/MarkedWindow'));
const OrgChartLauncher = lazyPart(() => import('../OrgChart/OrgChartLauncher'));
const PromptLibraryWindow = lazyPart(() => import('../../PromptLibrary/PromptLibraryWindow'));
const RecordWindow = lazyPart(() => import('../Record/RecordWindow'));
const RememberWindow = lazyPart(() => import('../Remember/RememberWindow'));
const RemindersWindow = lazyPart(() => import('../Reminders/RemindersWindow'));
const Rewrite = lazyPart(() => import('../ai/Rewrite'));
const ScrollCaptureWindow = lazyPart(() => import('../Captures/ScrollCaptureWindow'));
const StyleRefiner = lazyPart(() => import('../ai/StyleRefiner'));
const TruthTeller = lazyPart(() => import('../ai/TruthTeller'));

export type WindowId = ToolId | 'settings';
const PARTS: Partial<Record<string, {preload: () => void}>> = {
  assessment: DocumentAssessment,
  assign: AssignWorkWindow,
  assistant: AssistantWindow,
  bookmarks: BookmarksWindow,
  calendar: CalendarWindow,
  camera: CameraWindow,
  captures: CapturesWindow,
  contacts: ContactsWindow,
  contract: ContractReview,
  drive: DriveWindow,
  executive: ExecutiveEmail,
  flagged: MarkedWindow,
  humanizer: Humanizer,
  'image-text': ImageToText,
  important: MarkedWindow,
  'org-chart': OrgChartLauncher,
  prompts: PromptLibraryWindow,
  record: RecordWindow,
  refiner: StyleRefiner,
  remember: RememberWindow,
  reminders: RemindersWindow,
  rewrite: Rewrite,
  'scroll-capture': ScrollCaptureWindow,
  settings: BadgeSettingsWindow,
  truth: TruthTeller,
};
/** Starts downloading a tool's window: when the pointer is on its button, a moment before the click. */
export const preloadTool = (id: string) => PARTS[id]?.preload();

export interface ToolWindowsHandle {
  open: (id: WindowId) => void;
  toggle: (id: WindowId) => void;
}

const fetchFlagged = () => server.get<INotePage[]>('/api/notes/pages?isFlagged=true&summary=titles');
const fetchImportant = () => server.get<INotePage[]>('/api/notes/pages?isImportant=true&summary=titles');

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
            <RemindersWindow isOpen={shown('reminders')} onClose={close('reminders')} onNavigate={openNote} />
          )}
          {used('contacts') && <ContactsWindow isOpen={shown('contacts')} onClose={close('contacts')} />}
          {used('bookmarks') && <BookmarksWindow isOpen={shown('bookmarks')} onClose={close('bookmarks')} />}
          {used('remember') && <RememberWindow isOpen={shown('remember')} onClose={close('remember')} />}
          {used('rewrite') && <Rewrite isOpen={shown('rewrite')} onClose={close('rewrite')} />}
          {used('image-text') && <ImageToText isOpen={shown('image-text')} onClose={close('image-text')} />}
          {used('assessment') && <DocumentAssessment isOpen={shown('assessment')} onClose={close('assessment')} />}
          {used('assistant') && (
            <AssistantWindow
              geminiApiKey={permissions?.googleApiEnabled ? 'GEMINI_SCOPED' : null}
              isOpen={shown('assistant')}
              onClose={close('assistant')}
              openaiApiKey={permissions?.openAiApiEnabled ? 'MANAGED' : null}
            />
          )}
          {used('flagged') && (
            <MarkedWindow fetchItems={fetchFlagged} icon="flag" isOpen={shown('flagged')} onClose={close('flagged')} onSelect={openNote} title="Flagged notes" />
          )}
          {used('important') && (
            <MarkedWindow fetchItems={fetchImportant} icon="important" isOpen={shown('important')} onClose={close('important')} onSelect={openNote} title="Important notes" />
          )}
          {used('executive') && <ExecutiveEmail isOpen={shown('executive')} onClose={close('executive')} />}
          {used('refiner') && <StyleRefiner isOpen={shown('refiner')} onClose={close('refiner')} />}
          {used('contract') && <ContractReview isOpen={shown('contract')} onClose={close('contract')} />}
          {used('humanizer') && <Humanizer isOpen={shown('humanizer')} onClose={close('humanizer')} />}
          {used('truth') && <TruthTeller isOpen={shown('truth')} onClose={close('truth')} />}
          {used('calendar') && <CalendarWindow isOpen={shown('calendar')} onClose={close('calendar')} />}
          {used('drive') && <DriveWindow isOpen={shown('drive')} onClose={close('drive')} />}
          {used('settings') && <BadgeSettingsWindow isOpen={shown('settings')} onClose={close('settings')} />}
          {/* Stays after its first opening: a running recording shows as a small bar while the window is closed */}
          {used('record') ? <RecordWindow isOpen={shown('record')} onClose={close('record')} onOpen={() => set('record', true)} /> : <RecordKey onPress={() => set('record', true)} />}

          {/* These start fresh each time they are opened */}
          {isAdmin && shown('camera') && <CameraWindow onClose={close('camera')} />}
          {shown('assign') && <AssignWorkWindow onClose={close('assign')} />}
          {shown('org-chart') && <OrgChartLauncher onClose={close('org-chart')} onOpenSection={onOpenSection} />}
          {shown('prompts') && <PromptLibraryWindow onClose={close('prompts')} />}
          {shown('scroll-capture') && (
            <ScrollCaptureWindow
              isOpen
              onClose={close('scroll-capture')}
              onOpenLibrary={() => setWindows(prev => ({...prev, 'scroll-capture': false, captures: true}))}
            />
          )}
          {shown('captures') && (
            <CapturesWindow isOpen onClose={close('captures')} onNewCapture={() => setWindows(prev => ({...prev, 'scroll-capture': true, captures: false}))} />
          )}
        </>
      );
    },
  ),
);

export default ToolWindows;
