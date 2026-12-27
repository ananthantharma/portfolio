'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- small parts, drawn a few dozen at a time */
import {ExternalLink, MapPin, Plus, Video} from 'lucide-react';
import React, {useLayoutEffect, useMemo, useRef, useState} from 'react';

import ui from '../shell/ui.module.css';
import styles from './Calendar.module.css';
import {dayOf, hoursOf, inOrder, isOn, nameOfDay, type Placed, rowsOf, shortClock, textOf, whenOf} from './days';

export type OpenEvent = (placed: Placed, anchor: HTMLElement) => void;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const LINE = 22;
export const titleOf = ({event}: Placed) => event.summary || 'No title';
const events = (n: number) => (n ? `${n} event${n === 1 ? '' : 's'}` : 'nothing planned');

interface MonthProps {
  all: Placed[];
  /** The day a new event is being made for (or, on a phone, the day that is shown under the month) */
  chosen: string | null;
  month: string;
  onDay: (day: string, anchor: HTMLElement) => void;
  today: string;
  weeks: string[][];
}

function Weekdays() {
  return (
    <div aria-hidden className={styles.weekdays}>
      {WEEKDAYS.map(name => (
        <span key={name}>{name.slice(0, 3)}</span>
      ))}
    </div>
  );
}

/** The month, with as many events per day as there is room for. */
export function Month({all, chosen, month, onAdd, onDay, onEvent, today, weeks}: MonthProps & {onAdd: (day: string) => void; onEvent: OpenEvent}) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(4);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setRoom(Math.max(1, Math.floor((el.clientHeight / weeks.length - 32) / LINE)));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [weeks.length]);

  return (
    <div className={styles.month}>
      <Weekdays />
      <div className={styles.weeks} ref={box}>
        {weeks.map(days => {
          const rows = rowsOf(days, all);
          return (
            <div className={styles.week} key={days[0]}>
              {days.map((day, i) => {
                const lines = rows[i].length > room ? rows[i].slice(0, room - 1) : rows[i];
                const count = rows[i].filter(Boolean).length;
                const more = count - lines.filter(Boolean).length;
                return (
                  <div
                    aria-current={day === today ? 'date' : undefined}
                    className={styles.day}
                    data-chosen={day === chosen}
                    data-day={day}
                    data-other={!day.startsWith(month)}
                    key={day}
                    onClick={e => {
                      // Beside the events: a new one on this day
                      if (!(e.target as Element).closest('button')) onAdd(day);
                    }}>
                    <button aria-label={`${nameOfDay(day)}, ${events(count)}`} className={styles.number} onClick={e => onDay(day, e.currentTarget)} type="button">
                      {dayOf(day).getDate()}
                    </button>
                    {lines.map((placed, line) =>
                      placed ? <Chip day={day} isFirst={!i || day === placed.first} key={placed.event.id} onEvent={onEvent} placed={placed} /> : <i key={`gap${line}`} />,
                    )}
                    {more > 0 && (
                      <button className={styles.more} onClick={e => onDay(day, e.currentTarget)} type="button">
                        {more} more
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Chip({day, isFirst, onEvent, placed}: {day: string; isFirst: boolean; onEvent: OpenEvent; placed: Placed}) {
  const isBar = placed.isAllDay || placed.first !== placed.last;
  const title = titleOf(placed);
  return (
    <button
      aria-label={`${title}, ${hoursOf(placed, day)}`}
      className={styles.chip}
      data-bar={isBar}
      data-from={day === placed.first}
      data-to={day === placed.last}
      onClick={e => onEvent(placed, e.currentTarget)}
      type="button">
      {!placed.isAllDay && day === placed.first && <small>{shortClock(placed.start)}</small>}
      {/* A bar over several days says its name once a week */}
      {isFirst || !isBar ? <span>{title}</span> : null}
    </button>
  );
}

/** The month on a phone: a dot for each event. */
export function SmallMonth({all, chosen, month, onDay, today, weeks}: MonthProps) {
  return (
    <div className={styles.small}>
      <Weekdays />
      {weeks.flat().map(day => {
        const count = all.filter(placed => isOn(day, placed)).length;
        return (
          <button
            aria-current={day === today ? 'date' : undefined}
            aria-label={`${nameOfDay(day)}, ${events(count)}`}
            aria-pressed={day === chosen}
            data-day={day}
            data-other={!day.startsWith(month)}
            key={day}
            onClick={e => onDay(day, e.currentTarget)}
            type="button">
            <span>{dayOf(day).getDate()}</span>
            <small>
              {Array.from({length: Math.min(count, 4)}, (_, i) => (
                <i key={i} />
              ))}
            </small>
          </button>
        );
      })}
    </div>
  );
}

/** What is on one day. */
export function DayList({all, day, onEvent}: {all: Placed[]; day: string; onEvent: OpenEvent}) {
  const shown = all.filter(placed => isOn(day, placed)).sort(inOrder);
  return (
    <ul className={styles.lines}>
      {shown.map(placed => (
        <li key={placed.event.id}>
          <button data-bar={placed.isAllDay} onClick={e => onEvent(placed, e.currentTarget)} type="button">
            <small>{hoursOf(placed, day)}</small>
            <span>{titleOf(placed)}</span>
            {placed.event.location && <em>{placed.event.location}</em>}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The whole month as a list, day by day. */
export function Agenda({all, days, onEvent, today}: {all: Placed[]; days: string[]; onEvent: OpenEvent; today: string}) {
  const box = useRef<HTMLDivElement>(null);
  const busy = days.filter(day => all.some(placed => isOn(day, placed)));
  const start = busy.find(day => day >= today);
  // Starts at today; what has been is above it
  useLayoutEffect(() => {
    const line = start && start !== busy[0] ? box.current?.querySelector(`[data-day="${start}"]`) : null;
    line?.scrollIntoView({block: 'start'});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when another month opens, not when an event is added
  }, [days[0], !busy.length]);
  return (
    <div className={styles.agenda} ref={box}>
      {busy.map(day => (
        <section data-day={day} data-past={day < today} key={day}>
          <h4>
            {day === today && <b>Today</b>} {nameOfDay(day)}
          </h4>
          <DayList all={all} day={day} onEvent={onEvent} />
        </section>
      ))}
    </div>
  );
}

const URL_IN_TEXT = /(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/;
const isAddress = (text: string) => /^https?:\/\//.test(text);
/** Addresses in the text can be clicked. */
function Linked({text}: {text: string}) {
  return (
    <>
      {text.split(URL_IN_TEXT).map((part, i) =>
        isAddress(part) ? (
          <a href={part} key={i} rel="noopener noreferrer" target="_blank">
            {part.replace(/^https?:\/\/(www\.)?/, '')}
          </a>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** Everything about one event. */
export function EventCard({placed}: {placed: Placed}) {
  const {description, hangoutLink, htmlLink, location} = placed.event;
  const text = useMemo(() => textOf(description), [description]);
  return (
    <div className={styles.card}>
      <h3>{titleOf(placed)}</h3>
      <p>{whenOf(placed)}</p>
      {location && (
        <p>
          <MapPin /> <Linked text={location} />
        </p>
      )}
      {text && (
        <div className={styles.text}>
          <Linked text={text} />
        </div>
      )}
      <footer>
        {hangoutLink && (
          <a className={`${ui.btn} ${ui.primary}`} href={hangoutLink} rel="noopener noreferrer" target="_blank">
            <Video /> Join the call
          </a>
        )}
        {htmlLink && (
          <a className={`${ui.btn} ${ui.outline}`} href={htmlLink} rel="noopener noreferrer" target="_blank">
            <ExternalLink /> Open in Google Calendar
          </a>
        )}
      </footer>
    </div>
  );
}

/** One day, opened from its number or from "3 more". */
export function DayCard({all, day, onAdd, onEvent}: {all: Placed[]; day: string; onAdd: () => void; onEvent: OpenEvent}) {
  const isEmpty = !all.some(placed => isOn(day, placed));
  return (
    <div className={styles.card}>
      <h3>{nameOfDay(day)}</h3>
      {isEmpty ? <p>Nothing planned.</p> : <DayList all={all} day={day} onEvent={onEvent} />}
      <footer>
        <button className={`${ui.btn} ${ui.outline}`} onClick={onAdd} type="button">
          <Plus /> New event on this day
        </button>
      </footer>
    </div>
  );
}
