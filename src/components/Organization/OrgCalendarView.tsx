import {useEffect, useState} from 'react';
import {useSession} from 'next-auth/react';

interface CalendarEvent {
  id: string;
  summary: string;
  description?: string;
  start: {dateTime?: string; date?: string};
  end: {dateTime?: string; date?: string};
  location?: string;
}

export default function OrgCalendarView() {
  const {data: session} = useSession();
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [calError, setCalError] = useState<string | null>(null);
  const [view, setView] = useState<'day' | 'week' | 'month'>('week');

  useEffect(() => {
    fetch('/api/calendar')
      .then(async res => {
        if (!res.ok) throw new Error(await res.text());
        return res.json();
      })
      .then(data => {
        if (Array.isArray(data)) {
          setEvents(data);
        }
      })
      .catch(err => setCalError(err.message || 'Failed to load calendar'))
      .finally(() => setLoading(false));
  }, []);

  const getEventsForDay = (date: Date) => {
    return events.filter(ev => {
      const start = ev.start.dateTime || ev.start.date;
      if (!start) return false;
      const evDate = new Date(start);
      return (
        evDate.getFullYear() === date.getFullYear() &&
        evDate.getMonth() === date.getMonth() &&
        evDate.getDate() === date.getDate()
      );
    });
  };

  const getWeekDays = () => {
    const today = new Date();
    const startOfWeek = new Date(today);
    startOfWeek.setDate(today.getDate() - today.getDay());
    return Array.from({length: 7}, (_, i) => {
      const d = new Date(startOfWeek);
      d.setDate(startOfWeek.getDate() + i);
      return d;
    });
  };

  if (loading) {
    return (
      <div className="p-4">
        <p className="text-gray-500 text-sm">Loading calendar...</p>
      </div>
    );
  }

  const weekDays = getWeekDays();

  return (
    <div className="p-4">
      <div className="flex gap-2 mb-4">
        <button
          onClick={() => setView('day')}
          className={`px-3 py-1 rounded-md text-sm ${
            view === 'day' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700'
          }`}
        >
          Day
        </button>
        <button
          onClick={() => setView('week')}
          className={`px-3 py-1 rounded-md text-sm ${
            view === 'week' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700'
          }`}
        >
          Week
        </button>
        <button
          onClick={() => setView('month')}
          className={`px-3 py-1 rounded-md text-sm ${
            view === 'month' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700'
          }`}
        >
          Month
        </button>
      </div>
      {calError && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md">
          <p className="text-sm text-red-700">Calendar not connected. Sign in with Google to view events.</p>
        </div>
      )}
      {view === 'week' && (
        <div className="grid grid-cols-7 gap-2">
          {weekDays.map((day, idx) => {
            const dayEvents = getEventsForDay(day);
            const isToday = day.toDateString() === new Date().toDateString();
            return (
              <div
                key={idx}
                className={`p-2 rounded-md border min-h-[120px] ${isToday ? 'border-blue-500 bg-blue-50' : 'border-gray-200'}`}
              >
                <p className={`text-xs font-semibold mb-1 ${isToday ? 'text-blue-700' : 'text-gray-700'}`}>
                  {day.toLocaleDateString('en-US', {weekday: 'short'})}
                </p>
                <p className={`text-lg font-bold ${isToday ? 'text-blue-700' : 'text-gray-900'}`}>{day.getDate()}</p>
                <div className="mt-1 space-y-1">
                  {dayEvents.map(ev => (
                    <div key={ev.id} className="text-[11px] bg-white border border-gray-200 rounded px-1.5 py-1">
                      <p className="font-medium truncate">{ev.summary}</p>
                      {ev.start.dateTime && (
                        <p className="text-gray-500">
                          {new Date(ev.start.dateTime).toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit'})}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {view === 'day' && (
        <div className="space-y-2">
          {getEventsForDay(new Date()).length === 0 && <p className="text-gray-500 text-sm">No events today</p>}
          {getEventsForDay(new Date()).map(ev => (
            <div key={ev.id} className="p-3 bg-white border border-gray-200 rounded-md">
              <p className="font-medium">{ev.summary}</p>
              {ev.start.dateTime && (
                <p className="text-sm text-gray-500">
                  {new Date(ev.start.dateTime).toLocaleString()} -{' '}
                  {ev.end.dateTime && new Date(ev.end.dateTime).toLocaleTimeString()}
                </p>
              )}
              {ev.location && <p className="text-sm text-gray-500">{ev.location}</p>}
            </div>
          ))}
        </div>
      )}
      {view === 'month' && <p className="text-gray-500 text-sm">Month view coming soon</p>}
    </div>
  );
}
