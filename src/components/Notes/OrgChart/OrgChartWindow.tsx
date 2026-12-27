'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one window; its cards are memoized */
import {Sparkles, X} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';

import {isTyping} from '@/lib/bookmarksClient';

import AskText from '../shell/AskText';
import {askFirst} from '../shell/feedback';
import lib from '../shell/library.module.css';
import {type MenuEntry, useMenu} from '../shell/Menu';
import ui from '../shell/ui.module.css';
import {useBeforeClose, useIsOnTop} from '../shell/Window';
import {useMedia} from '../useMedia';
import AddPanel from './AddPanel';
import type {Everything} from './chartApi';
import ChartArea from './ChartArea';
import CoveragePanel from './CoveragePanel';
import DraftPanel from './DraftPanel';
import styles from './OrgChart.module.css';
import {has, type Highlight, isLit, marksOf, teamsOf} from './people';
import PersonPanel from './PersonPanel';
import {Head, MarksRow, type Mode, type Panel} from './Toolbar';
import type {OrgPerson} from './types';
import {type Added, useChart} from './useChart';
import {useDraft} from './useDraft';

interface Props {
  all: Everything;
  /** Hears every key while this is open */
  keys: React.MutableRefObject<((e: KeyboardEvent) => void) | null>;
  /** Asks first when something would be lost */
  onClose: () => void;
  /** Closes at once, and goes to a page */
  onOpenPage: (person: OrgPerson) => void;
}

/** The chart that is open: who reports to whom, and who takes care of what. */
export default function OrgChartWindow({all, keys, onClose, onOpenPage}: Props) {
  const chart = useChart(all);
  const {opening, people, staff} = chart;
  const draft = useDraft(chart);
  const {proposal} = draft;
  const [mode, setMode] = useState<Mode>('view');
  const [panel, setPanel] = useState<Panel | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [underId, setUnderId] = useState<string | null>(null);
  const [lit, setLit] = useState<Highlight | null>(null);
  const [asking, setAsking] = useState<{anchor: HTMLElement; what: 'name' | 'new'} | null>(null);
  const {menu, open: openMenu} = useMenu();
  const isOnTop = useIsOnTop();
  const isNarrow = useMedia('(max-width: 760px)');
  const isTouch = useMedia('(pointer: coarse)');

  // ─── What is shown: the chart, or the draft that may replace it ────────────
  const shown = proposal ? proposal.people : people;
  const teams = useMemo(() => teamsOf(shown), [shown]);
  const marks = useMemo(() => marksOf(shown), [shown]);
  // Nobody has it any more: then everyone is shown as usual
  const highlight = lit && has(marks, lit) ? lit : null;
  const changed = useMemo(() => new Map(proposal?.changes.flatMap(({id, kind}) => (kind === 'removed' ? [] : [[id, kind] as const]))), [proposal]);
  const available = useMemo(() => {
    const here = new Set(people.map(p => p.staffId));
    return staff.filter(s => !here.has(s._id));
  }, [people, staff]);
  const selected = proposal ? undefined : people.find(p => p.id === selectedId);
  const isEditing = mode === 'edit' && !proposal;
  // A panel about someone who is gone, or that would change what is only a draft, isn't there
  const shownPanel = (panel === 'person' && !selected) || (panel === 'add' && proposal) ? null : panel;

  useEffect(() => {
    setSelectedId(null);
    setUnderId(null);
    setPanel(now => (now === 'person' ? null : now));
  }, [opening]);

  // ─── What can be done ──────────────────────────────────────────────────────
  const leave = async () => {
    const isSure = !proposal || (await askFirst({body: 'It isn’t applied to the chart yet.', confirmLabel: 'Discard the draft', danger: true, title: 'Leave the draft?'}));
    return isSure && chart.leave();
  };
  useBeforeClose(leave);
  const show = (id: string) => {
    if (proposal) return;
    setSelectedId(id);
    setPanel('person');
  };
  const startAdd = (under: string | null) => {
    setMode('edit');
    setUnderId(under);
    setPanel('add');
  };
  const add = (who: Added, {isMany = false, withPage = false} = {}) => {
    const under = people.some(p => p.id === underId) ? underId : null;
    const person = chart.add(under, who);
    if (!person) return;
    setSelectedId(person.id);
    setFreshId(who.from ? null : person.id);
    if (!isMany) setPanel('person');
    if (withPage) void chart.makePage(person.id, {isNew: true});
  };
  const apply = () => {
    draft.apply();
    setPanel(null);
  };
  const choose = async (next: typeof chart.chart) => {
    if (next !== chart.chart && (await leave())) chart.open(next);
  };
  const startNew = async (anchor: HTMLElement) => {
    if (await leave()) setAsking({anchor, what: 'new'});
  };
  const openPage = async (person: OrgPerson) => {
    if (person.sectionId && (await leave())) onOpenPage(person);
  };
  const light = (next: Highlight | null) => {
    setLit(next);
    // On a phone the panel lies over the chart it lights up
    if (isNarrow && next) setPanel(null);
  };
  const lightMenu = (e: React.MouseEvent) => {
    const choice = (kind: Highlight['kind'], value: string, label = value): MenuEntry => ({checked: isLit(highlight, kind, value), label, onSelect: () => light(isLit(highlight, kind, value) ? null : {kind, value})});
    openMenu(
      e,
      [
        marks.bundles.length > 0 && {kind: 'heading', label: 'Bundles'},
        ...marks.bundles.map(value => choice('bundle', value)),
        marks.lobs.length > 0 && {kind: 'heading', label: 'Lines of business'},
        ...marks.lobs.map(value => choice('lob', value)),
        marks.tags.length > 0 && {kind: 'heading', label: 'Type'},
        ...marks.tags.map(({count, label, value}) => choice('tag', value, `${label} ${count}`)),
        highlight && {kind: 'separator'},
        highlight && {Icon: X, label: 'Show everyone the same', onSelect: () => setLit(null)},
      ],
      'Highlight',
    );
  };
  // ─── Keys ──────────────────────────────────────────────────────────────────
  const onKey = (e: KeyboardEvent) => {
    const isWithCtrl = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
    const isSave = isWithCtrl && e.key.toLowerCase() === 's';
    // The note behind the window hears Ctrl S first; here it is meant for the chart
    if ((e.defaultPrevented && !isSave) || e.isComposing || !isOnTop() || (e.target instanceof Element && e.target.closest('dialog'))) return;
    const field = document.activeElement;
    if (e.key === 'Escape' && shownPanel) {
      // What is half typed in a field of the panel is taken along when the field is left
      if (field instanceof HTMLElement) field.blur();
      setPanel(null);
    } else if (isSave) {
      if (field instanceof HTMLElement && isTyping(field)) {
        field.blur();
        field.focus({preventScroll: true});
      }
      if (!proposal) void chart.save();
    } else if (isWithCtrl && e.key.toLowerCase() === 'z' && !isTyping(e.target) && !proposal) chart.undo();
    else return;
    e.preventDefault();
  };
  const latest = useRef(onKey);
  latest.current = onKey;
  useEffect(() => {
    keys.current = e => latest.current(e);
    return () => {
      keys.current = null;
    };
  }, [keys]);

  const isEmpty = !shown.length;
  const canLight = marks.bundles.length + marks.lobs.length + marks.tags.length > 0;
  return (
    <div className={styles.window} data-panel={!!shownPanel}>
      <Head
        chart={chart}
        isNarrow={isNarrow}
        isPreview={!!proposal}
        mode={mode}
        onAdd={() => (shownPanel === 'add' ? setPanel(null) : startAdd(null))}
        onChart={next => void choose(next)}
        onClose={onClose}
        onHighlight={isNarrow && canLight ? lightMenu : undefined}
        onMenu={openMenu}
        onMode={setMode}
        onNew={anchor => void startNew(anchor)}
        onPanel={next => setPanel(shownPanel === next ? null : next)}
        onRename={anchor => setAsking({anchor, what: 'name'})}
        panel={shownPanel}
        people={shown}
      />
      {!isNarrow && canLight && <MarksRow highlight={highlight} marks={marks} onHighlight={light} />}
      {chart.error && (
        <div className={styles.error} role="alert">
          <span>{chart.error}</span>
          <button aria-label="Dismiss" className={`${ui.iconBtn} ${ui.small}`} onClick={chart.clearError} type="button">
            <X />
          </button>
        </div>
      )}

      <div className={lib.body}>
        <main className={`${lib.main} ${styles.main}`}>
          {proposal && (
            <div className={styles.preview} role="status">
              <Sparkles />
              <p>
                <b>This is a draft.</b> {proposal.summary}
              </p>
              {shownPanel !== 'draft' && (
                <>
                  <button className={ui.btn} onClick={draft.discard} type="button">
                    Discard
                  </button>
                  <button className={`${ui.btn} ${ui.primary}`} onClick={apply} type="button">
                    Apply
                  </button>
                </>
              )}
            </div>
          )}
          {isEmpty ? (
            <div className={styles.canvas}>
              <div className={lib.empty}>
                <b>Nobody on this chart yet</b>
                <p>Add people from your People notebooks. Or paste a team list, notes or an email, and have the chart drafted.</p>
                <div className={styles.first}>
                  <button className={`${ui.btn} ${shownPanel ? ui.outline : ui.primary}`} onClick={() => setPanel('draft')} type="button">
                    <Sparkles /> Draft with AI
                  </button>
                  <button className={`${ui.btn} ${ui.outline}`} onClick={() => startAdd(null)} type="button">
                    Add people
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <ChartArea
              highlight={highlight}
              isEditing={isEditing}
              isTouch={isTouch}
              marks={changed}
              name={chart.name}
              onAddReport={startAdd}
              onMove={chart.move}
              onNobody={() => {
                setSelectedId(null);
                if (panel === 'person') setPanel(null);
              }}
              onRemove={chart.remove}
              onShow={show}
              opening={opening}
              panel={shownPanel}
              people={shown}
              selectedId={selected?.id || null}
              teams={teams}
            />
          )}
        </main>

        {shownPanel === 'person' && selected && (
          <PersonPanel
            available={available}
            chart={chart}
            isFresh={freshId === selected.id}
            marks={marks}
            onAdd={() => startAdd(selected.id)}
            onClose={() => setPanel(null)}
            onOpenPage={() => void openPage(selected)}
            person={selected}
          />
        )}
        {shownPanel === 'add' && <AddPanel available={available} onAdd={add} onClose={() => setPanel(null)} onShow={show} people={people} under={people.find(p => p.id === underId)} />}
        {shownPanel === 'draft' && <DraftPanel draft={draft} onApply={apply} onClose={() => setPanel(null)} />}
        {shownPanel === 'coverage' && <CoveragePanel highlight={highlight} marks={marks} onClose={() => setPanel(null)} onHighlight={light} people={shown} />}
      </div>
      {menu}
      {asking && (
        <AskText
          anchor={asking.anchor}
          done={asking.what === 'new' ? 'Create' : 'Rename'}
          label="Name of the chart"
          onClose={() => setAsking(null)}
          onDone={name => {
            if (asking.what === 'name') return chart.rename(name);
            chart.create(name);
            setMode('edit');
          }}
          value={asking.what === 'new' ? `Team ${chart.charts.length + 1}` : chart.name}
        />
      )}
    </div>
  );
}
