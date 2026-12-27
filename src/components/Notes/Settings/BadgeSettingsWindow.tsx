'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one small form */
import {ChevronDown, SlidersHorizontal} from 'lucide-react';
import React, {useRef, useState} from 'react';

import {type BadgeSettings, useBadgeSettings} from '../BadgeSettingsContext';
import {askFirst} from '../shell/feedback';
import {type MenuEntry, useMenu} from '../shell/Menu';
import ui from '../shell/ui.module.css';
import Window from '../shell/Window';
import styles from './Settings.module.css';

type Limit = keyof BadgeSettings['thresholds'];
type Colour = keyof BadgeSettings['colors'];
type Pulse = keyof BadgeSettings['animations'];

/** The colour is a class that is saved as it is, so each must be written out here in full. (The site has a yellow of its own, without shades.) */
const COLOURS = [
  {label: 'Red', value: 'bg-red-500'},
  {label: 'Orange', value: 'bg-orange-500'},
  {label: 'Yellow', value: 'bg-yellow'},
  {label: 'Green', value: 'bg-green-500'},
  {label: 'Blue', value: 'bg-blue-500'},
  {label: 'Purple', value: 'bg-purple-500'},
  {label: 'Pink', value: 'bg-pink-500'},
  {label: 'Grey', value: 'bg-gray-500'},
].map(colour => ({...colour, Icon: () => <i className={`${styles.dot} ${colour.value}`} />}));
const PULSES = [
  {label: 'Very fast, 0.5 s', value: '0.5s'},
  {label: 'Fast, 1 s', value: '1s'},
  {label: 'Medium, 2 s', value: '2s'},
  {label: 'Slow, 3 s', value: '3s'},
  {label: 'Very slow, 5 s', value: '5s'},
];
const ROWS: {id: Colour; label: string; when: string}[] = [
  {id: 'critical', label: 'Critical', when: 'Late, or due within'},
  {id: 'urgent', label: 'Urgent', when: 'Due within'},
  {id: 'upcoming', label: 'Upcoming', when: 'Due within'},
  {id: 'planned', label: 'Planned', when: 'Due within'},
  {id: 'longTerm', label: 'Long term', when: 'Due after'},
];
const LIMITS: Limit[] = ['critical', 'urgent', 'upcoming', 'planned'];
const isPulsing = (id: Colour): id is Pulse => id === 'critical' || id === 'urgent';

/** "Rose" for bg-rose-400: colours that were chosen elsewhere keep their name. */
const colourName = (value: string) => COLOURS.find(colour => colour.value === value)?.label ?? value.replace(/^bg-([a-z]?)([a-z]*).*$/, (_, first: string, rest: string) => first.toUpperCase() + rest);

interface Draft {
  animations: BadgeSettings['animations'];
  colors: BadgeSettings['colors'];
  days: Record<Limit, string>;
}
const draftOf = ({animations, colors, thresholds}: BadgeSettings): Draft => ({
  animations: {critical: animations.critical, urgent: animations.urgent},
  colors: {...colors},
  days: Object.fromEntries(LIMITS.map(id => [id, String(thresholds[id])])) as Record<Limit, string>,
});
const numberOf = (text: string) => (/^\s*-?\d{1,4}\s*$/.test(text) ? Number(text) : NaN);

/** What is wrong with the days, by row: each needs a number, and more days than the one above. */
function check(days: Draft['days']) {
  const wrong: Partial<Record<Limit, string>> = {};
  let least = -Infinity;
  for (const id of LIMITS) {
    const value = numberOf(days[id]);
    if (Number.isNaN(value)) wrong[id] = 'Needs a whole number';
    else if (value <= least) wrong[id] = `Needs to be more than ${least}`;
    else least = value;
  }
  return wrong;
}

/** What the dots beside notebooks, sections and pages mean: from how many days on, which colour, how fast they pulse. */
export default function BadgeSettingsWindow({isOpen, onClose}: {isOpen: boolean; onClose: () => void}) {
  const {loading, settings} = useBadgeSettings();
  if (!isOpen) return null;
  return loading ? (
    <Window Icon={SlidersHorizontal} label="Settings" onClose={onClose} title="Settings" width="620px">
      <div aria-label="Loading" className={styles.loading} role="status">
        {ROWS.map(row => (
          <i key={row.id} />
        ))}
      </div>
    </Window>
  ) : (
    <Form onClose={onClose} settings={settings} />
  );
}

function Form({onClose, settings}: {onClose: () => void; settings: BadgeSettings}) {
  const {updateSettings} = useBadgeSettings();
  const [start] = useState(() => draftOf(settings));
  const [draft, setDraft] = useState(start);
  const [isTold, setIsTold] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const {menu, open} = useMenu();
  const wrong = check(draft.days);

  const leave = async () => {
    const isChanged = JSON.stringify(draft) !== JSON.stringify(start);
    if (!isChanged || (await askFirst({body: 'What you changed here isn’t saved.', confirmLabel: 'Discard the changes', danger: true, title: 'Leave without saving?'}))) onClose();
  };
  const save = async () => {
    const first = LIMITS.find(id => wrong[id]);
    if (first) {
      setIsTold(true);
      form.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
      return;
    }
    setIsSaving(true);
    setError(null);
    const next: BadgeSettings = {...settings, animations: draft.animations, colors: draft.colors, thresholds: Object.fromEntries(LIMITS.map(id => [id, numberOf(draft.days[id])])) as BadgeSettings['thresholds']};
    if (await updateSettings(next)) {
      onClose();
      return;
    }
    setError('Not saved. Check your connection and try again; your changes are still here.');
    setIsSaving(false);
  };

  const colourMenu = (id: Colour): MenuEntry[] => {
    const now = draft.colors[id];
    const other = COLOURS.some(colour => colour.value === now) ? [] : [{Icon: () => <i className={`${styles.dot} ${now}`} />, label: colourName(now), value: now}];
    return [...other, ...COLOURS].map(({Icon, label, value}) => ({checked: value === now, Icon, label, onSelect: () => setDraft(d => ({...d, colors: {...d.colors, [id]: value}}))}));
  };
  const pulseMenu = (id: Pulse): MenuEntry[] => PULSES.map(({label, value}) => ({checked: value === draft.animations[id], label, onSelect: () => setDraft(d => ({...d, animations: {...d.animations, [id]: value}}))}));

  return (
    <Window Icon={SlidersHorizontal} isBusy={isSaving} label="Settings" onClose={() => void leave()} subtitle="What the dots beside notebooks, sections and pages mean" title="Settings" width="620px">
      <form
        className={styles.form}
        noValidate
        onSubmit={e => {
          e.preventDefault();
          if (!isSaving) void save();
        }}
        ref={form}>
        <div aria-hidden className={styles.heads}>
          <span>When the next to-do is</span>
          <span>Colour</span>
          <span>Pulse</span>
        </div>
        {ROWS.map(({id, label, when}) => {
          const limit = id === 'longTerm' ? null : id;
          const pulse = isPulsing(id) ? draft.animations[id] : null;
          const problem = isTold && limit && wrong[limit];
          return (
            <div aria-label={label} className={styles.row} key={id} role="group">
              <span aria-hidden className={styles.badge}>
                <i className={`${styles.dot} ${draft.colors[id]} ${pulse ? 'animate-pulse' : ''}`} style={pulse ? {animationDuration: pulse} : undefined} />
              </span>
              <b>{label}</b>
              <label className={styles.when}>
                {when}
                {limit ? (
                  <input
                    aria-describedby={problem ? `${id}-problem` : undefined}
                    aria-invalid={!!problem}
                    aria-label={`${label}: ${when.toLowerCase()} how many days`}
                    autoComplete="off"
                    className={ui.field}
                    inputMode="numeric"
                    maxLength={4}
                    name={id}
                    onChange={e => setDraft(d => ({...d, days: {...d.days, [limit]: e.target.value}}))}
                    value={draft.days[limit]}
                  />
                ) : (
                  ` ${draft.days.planned.trim() || '…'} `
                )}
                days
              </label>
              <button aria-haspopup="menu" aria-label={`Colour: ${colourName(draft.colors[id])}`} className={styles.choice} onClick={e => open(e, colourMenu(id), `Colour of ${label}`)} type="button">
                <i className={`${styles.dot} ${draft.colors[id]}`} />
                <span>{colourName(draft.colors[id])}</span>
                <ChevronDown />
              </button>
              {isPulsing(id) ? (
                <button aria-haspopup="menu" aria-label={`Pulse: ${PULSES.find(p => p.value === pulse)?.label ?? pulse}`} className={styles.choice} onClick={e => open(e, pulseMenu(id), `Pulse of ${label}`)} type="button">
                  <span>{PULSES.find(p => p.value === pulse)?.label ?? pulse}</span>
                  <ChevronDown />
                </button>
              ) : (
                <span className={styles.steady}>Doesn’t pulse</span>
              )}
              {problem && (
                <small className={styles.problem} id={`${id}-problem`}>
                  {problem}
                </small>
              )}
            </div>
          );
        })}
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <footer className={styles.foot}>
          <p>To-dos without a date are purple.</p>
          <button className={`${ui.btn} ${ui.outline}`} onClick={() => void leave()} type="button">
            Cancel
          </button>
          <button aria-busy={isSaving} className={`${ui.btn} ${ui.primary}`} type="submit">
            {isSaving ? 'Saving…' : error ? 'Try again' : 'Save'}
          </button>
        </footer>
      </form>
      {menu}
    </Window>
  );
}
