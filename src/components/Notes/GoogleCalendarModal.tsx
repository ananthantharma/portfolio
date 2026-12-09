import {useState} from 'react';
import {useSession} from 'next-auth/react';
import OrgCalendarView from '../Organization/OrgCalendarView';

interface GoogleCalendarModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function GoogleCalendarModal({isOpen, onClose}: GoogleCalendarModalProps) {
  const {data: session} = useSession();
  // Connected gate only — the access token is never exposed to the browser.
  const calendarConnected = !!session?.user?.googleApiEnabled;

  const [draggedEvent, setDraggedEvent] = useState<any>(null);

  const handleDragStart = (e: React.DragEvent, event: any) => {
    setDraggedEvent(event);
    e.dataTransfer.setData('text/plain', JSON.stringify(event));
    e.dataTransfer.effectAllowed = 'copy';
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50" onClick={onClose}>
      <div
        className="bg-white dark:bg-[#181A1B] rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-700">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Google Calendar</h2>
          <button
            onClick={onClose}
            className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 text-xl leading-none"
          >
            ×
          </button>
        </div>
        <div className="flex-1 overflow-y-auto">
          {calendarConnected ? (
            <OrgCalendarView />
          ) : (
            <div className="p-8 text-center">
              <p className="text-gray-600 dark:text-gray-400 mb-4">
                Connect your Google account to view your calendar events here.
              </p>
              <p className="text-sm text-gray-500 dark:text-gray-500">
                Sign in with Google to enable calendar access.
              </p>
            </div>
          )}
        </div>
        {!calendarConnected && (
          <div className="px-6 py-3 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-[#202324]">
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Calendar is not connected. Sign in with Google to enable it.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
