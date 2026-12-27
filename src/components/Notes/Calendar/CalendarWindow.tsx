'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a window that is drawn only while it is open */
import {CalendarCheck, CalendarDays, ChevronLeft, ChevronRight, ExternalLink, MoreHorizontal, Plus, RefreshCw} from 'lucide-react';
import {useSession} from 'next-auth/react';
import React, {useEffect, useMemo, useRef, useState} from 'react';

import ConnectGoogle from '../shell/ConnectGoogle';
import {askFirst, notify} from '../shell/feedback';
import {isTyping} from '../shell/keys';
import lib from '../shell/library.module.css';
import {Popover, useMenu} from '../shell/Menu';
import Segments from '../shell/Segments';
import ui from '../shell/ui.module.css';
import Window, {CloseButton, type FrameControls, MaxButton, useBeforeClose, useIsOnTop} from '../shell/Window';
import {useMedia} from '../useMedia';
import styles from './Calendar.module.css';
import {blank, type Draft, keyOf, nameOfDay, nameOfMonth, type Placed, placeEvent, withStart} from './days';
import EventForm from './EventForm';
import {Agenda, DayCard, DayList, EventCard, Month, type OpenEvent, SmallMonth, titleOf} from './parts';
import {type Calendar, useCalendar, weeksIn} from './useCalendar';

type View = 'list' | 'month';
type Card = {anchor: HTMLElement; day: string} | {anchor: HTMLElement; placed: Placed};
const VIEWS: {id: View; label: string}[] = [
  {id: 'month', label: 'Month'},
  {id: 'list', label: 'List'},
];
const VIEW_KEY = 'CALENDAR_VIEW_V1';
const readView = (): View => {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'month';
  } catch {
    return 'month';
  }
};
const monthOf = (day: string) => day.slice(0, 7);

/** Your Google Calendar, a month at a time. */
export default function CalendarWindow({isOpen, onClose}: {isOpen: boolean; onClose: () => void}) {
  const {data: session} = useSession();
  const calendar = useCalendar();
  if (!isOpen) return null;
  return (
    <Window height="min(800px, 92dvh)" label="Calendar" maxKey="CALENDAR_WINDOW_MAX" onClose={onClose} width="1160px">
      {frame => <Board calendar={calendar} frame={frame} isConnected={!!session?.googleConnected} />}
    </Window>
  );
}

function Board({calendar, frame, isConnected}: {calendar: Calendar; frame: FrameControls; isConnected: boolean}) {
  const {add, busy, errors, load, months} = calendar;
  const today = keyOf(new Date());
  const [month, setMonth] = useState(monthOf(today));
  const [day, setDay] = useState(today);
  const [view, setView] = useState(readView);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const {menu, open: openMenu} = useMenu();
  const isOnTop = useIsOnTop();
  const isNarrow = useMedia('(max-width: 760px)');
  const events = months[month];
  const error = errors[month];
  const weeks = useMemo(() => weeksIn(month), [month]);
  const all = useMemo(() => (events || []).map(placeEvent).filter((placed): placed is Placed => !!placed), [events]);
  const days = useMemo(() => weeks.flat().filter(each => monthOf(each) === month), [month, weeks]);
  const isEmpty = !!events && !all.some(placed => placed.last >= days[0] && placed.first <= days[days.length - 1]);

  useEffect(() => {
    if (isConnected) void load(month);
  }, [isConnected, load, month]);

  // ─── What can be done ──────────────────────────────────────────────────────
  const show = (next: string) => {
    setCard(null);
    setMonth(next);
    setDay(next === monthOf(today) ? today : `${next}-01`);
  };
  const turn = (by: number) => {
    const [year, number] = month.split('-').map(Number);
    show(monthOf(keyOf(new Date(year, number - 1 + by, 1))));
  };
  const choose = (next: View) => {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // storage unavailable
    }
  };
  /** Another day while the form is open moves the event there. */
  const addOn = (on: string) => {
    setCard(null);
    setDay(on);
    setDraft(draft ? withStart(draft, on, draft.from) : blank(on));
  };
  const addNew = () => addOn(monthOf(day) === month ? day : `${month}-01`);
  const isSaving = useRef(false);
  const leave = async () => {
    if (!draft) return true;
    // Too late to discard it: how it went is there in a moment
    if (isSaving.current) return false;
    const isWritten = !!(draft.title.trim() || draft.notes.trim() || draft.place.trim());
    const isSure = !isWritten || (await askFirst({body: 'It isn’t saved yet.', confirmLabel: 'Discard it', danger: true, title: 'Leave the new event?'}));
    if (isSure) setDraft(null);
    return isSure;
  };
  useBeforeClose(leave);
  const save = async () => {
    if (!draft) return;
    isSaving.current = true;
    await add(draft).finally(() => {
      isSaving.current = false;
    });
    notify(`“${draft.title.trim()}” is in your calendar`);
    setDraft(null);
    setMonth(monthOf(draft.day));
    setDay(draft.day);
    void load(monthOf(draft.day));
  };
  const openEvent: OpenEvent = (placed, anchor) => setCard(now => (now && 'placed' in now && now.anchor === anchor ? null : {anchor, placed}));

  // ─── Keys ──────────────────────────────────────────────────────────────────
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || !isOnTop() || (e.target instanceof Element && e.target.closest('dialog, [data-n-pop]'))) return;
    if (e.key === 'Escape' && draft) void leave();
    else if (!isConnected || isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    else if (e.key === 'ArrowLeft') turn(-1);
    else if (e.key === 'ArrowRight') turn(1);
    else if (e.key === 't') show(monthOf(today));
    else if (e.key === 'n' && !draft) addNew();
    else return;
    e.preventDefault();
  };
  const latest = useRef(onKey);
  latest.current = onKey;
  useEffect(() => {
    const listen = (e: KeyboardEvent) => latest.current(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  const [year, number] = month.split('-').map(Number);
  const shared = {all, month, today, weeks};
  const newButton = (
    <button aria-label="New event" className={`${ui.btn} ${ui.primary}`} data-tip-keys="N" onClick={addNew} type="button">
      <Plus /> New{!isNarrow && ' event'}
    </button>
  );
  const turning = (
    <div className={styles.turn}>
      <button aria-label="Previous month" className={ui.iconBtn} data-tip="Previous month" data-tip-keys="←" onClick={() => turn(-1)} type="button">
        <ChevronLeft />
      </button>
      <button aria-label="Next month" className={ui.iconBtn} data-tip="Next month" data-tip-keys="→" onClick={() => turn(1)} type="button">
        <ChevronRight />
      </button>
      <h3 aria-live="polite">{nameOfMonth(month)}</h3>
      {!isNarrow && (
        <button className={`${ui.btn} ${ui.outline}`} data-tip-keys="T" disabled={month === monthOf(today) && day === today} onClick={() => show(monthOf(today))} type="button">
          Today
        </button>
      )}
    </div>
  );
  const google = `https://calendar.google.com/calendar/r/month/${year}/${number}/1`;
  const spins = busy.includes(month) ? styles.spin : '';
  const views = <Segments label="Show as" onChange={choose} options={VIEWS} value={view} />;

  return (
    <div className={styles.window}>
      <header className={styles.top}>
        <h2>
          <CalendarDays /> Calendar
        </h2>
        {isConnected && !isNarrow && turning}
        <span className={lib.gap} />
        {isConnected && (
          <>
            {!isNarrow && (
              <>
                <button aria-label="Refresh" className={ui.iconBtn} data-tip="Refresh" onClick={() => void load(month)} type="button">
                  <RefreshCw className={spins} />
                </button>
                <a aria-label="Open Google Calendar" className={ui.iconBtn} data-tip="Open Google Calendar" href={google} rel="noopener noreferrer" target="_blank">
                  <ExternalLink />
                </a>
                {views}
              </>
            )}
            {newButton}
          </>
        )}
        {!isNarrow && <MaxButton isMax={frame.isMax} onToggle={frame.toggleMax} />}
        <CloseButton onClose={frame.close} />
      </header>
      {isConnected && isNarrow && (
        <div className={styles.second}>
          {turning}
          <span className={lib.gap} />
          <button
            aria-haspopup="menu"
            aria-label="More"
            className={ui.iconBtn}
            onClick={e =>
              openMenu(
                e,
                [
                  {Icon: CalendarCheck, label: 'Go to today', onSelect: () => show(monthOf(today))},
                  {Icon: RefreshCw, label: 'Refresh', onSelect: () => void load(month)},
                  {Icon: ExternalLink, label: 'Open Google Calendar', onSelect: () => window.open(google, '_blank', 'noopener')},
                ],
                'More',
                'end',
              )
            }
            type="button">
            <MoreHorizontal />
          </button>
          {views}
        </div>
      )}

      {isConnected ? (
        <div className={`${lib.body} ${styles.body}`}>
          <main className={styles.main}>
            {error && (
              <div className={styles.failed} role="alert">
                <p>
                  <b>{events ? 'Not up to date.' : 'This month couldn’t be loaded.'}</b> {error}
                </p>
                {/sign in/.test(error) ? (
                  <ConnectGoogle />
                ) : (
                  <button className={`${ui.btn} ${ui.outline}`} onClick={() => void load(month)} type="button">
                    Try again
                  </button>
                )}
              </div>
            )}
            {view === 'month' && !isNarrow && (
              <Month {...shared} chosen={draft?.day || null} onAdd={addOn} onDay={(on, anchor) => setCard(now => (now?.anchor === anchor ? null : {anchor, day: on}))} onEvent={openEvent} />
            )}
            {view === 'month' && isNarrow && (
              <div className={styles.scroll}>
                <SmallMonth {...shared} chosen={day} onDay={setDay} />
                <section className={styles.under}>
                  <h4>{nameOfDay(day)}</h4>
                  <DayList all={all} day={day} onEvent={openEvent} />
                  {events && !all.some(placed => day >= placed.first && day <= placed.last) && <p>Nothing planned.</p>}
                </section>
              </div>
            )}
            {view === 'list' && (
              <div className={styles.scroll}>
                {!events && !error && (
                  <div aria-label="Loading" className={styles.loading} role="status">
                    {[0, 1, 2, 3, 4, 5].map(i => (
                      <i key={i} />
                    ))}
                  </div>
                )}
                {isEmpty ? (
                  <div className={lib.empty}>
                    <b>Nothing planned in {nameOfMonth(month)}</b>
                    <p>Events from your Google Calendar show here, day by day.</p>
                    {newButton}
                  </div>
                ) : (
                  <Agenda all={all} days={days} onEvent={openEvent} today={today} />
                )}
              </div>
            )}
          </main>
          {draft && <EventForm draft={draft} onChange={setDraft} onLeave={() => void leave()} onSave={save} />}
        </div>
      ) : (
        <div className={lib.empty}>
          <b>Connect your Google account</b>
          <p>Your events then show here, and you can add new ones. You go to Google to agree and come right back.</p>
          <ConnectGoogle />
        </div>
      )}
      {card && (
        <Popover anchor={card.anchor} key={'day' in card ? card.day : card.placed.event.id} label={'day' in card ? nameOfDay(card.day) : titleOf(card.placed)} onClose={() => setCard(null)} width={isNarrow ? undefined : 360}>
          {'day' in card ? <DayCard all={all} day={card.day} onAdd={() => addOn(card.day)} onEvent={placed => setCard({anchor: card.anchor, placed})} /> : <EventCard placed={card.placed} />}
        </Popover>
      )}
      {menu}
    </div>
  );
}
