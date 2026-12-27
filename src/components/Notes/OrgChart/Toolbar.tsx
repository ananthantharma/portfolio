'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- drawn with the window */
import {Check, ChevronDown, Highlighter, ImageDown, Layers, ListChecks, Minus, Network, Pencil, Plus, Sparkles, Trash2, Undo2, UserPlus} from 'lucide-react';
import React from 'react';

import type {MenuEntry} from '../shell/Menu';
import Segments from '../shell/Segments';
import ui from '../shell/ui.module.css';
import {CloseButton} from '../shell/Window';
import {Chip} from './bits';
import styles from './OrgChart.module.css';
import {type Highlight, isLit, type Marks, plural} from './people';
import type {OrgPerson} from './types';
import type {Canvas} from './useCanvas';
import type {Chart} from './useChart';

export type Panel = 'add' | 'coverage' | 'draft' | 'person';
export type Mode = 'edit' | 'view';

/** "8 people, 2 with a People page, 1 placeholder, 2 on rotation" */
const summaryOf = (people: OrgPerson[]) => {
  const count = (is: (p: OrgPerson) => unknown) => people.filter(is).length;
  const open = count(p => p.placeholder);
  const moving = count(p => p.engagement === 'rotation');
  return [plural(people.length - open, 'person', 'people'), `${count(p => p.sectionId)} with a People page`, open && plural(open, 'placeholder'), moving && `${moving} on rotation`].filter(Boolean).join(', ');
};

interface HeadProps {
  chart: Chart;
  /** A draft is being looked at: nothing can be changed until it is applied or discarded */
  isPreview: boolean;
  isNarrow: boolean;
  mode: Mode;
  onAdd: () => void;
  onChart: (chart: Chart['chart']) => void;
  onClose: () => void;
  onHighlight?: (e: React.MouseEvent) => void;
  onMenu: (e: React.MouseEvent, entries: MenuEntry[], label: string) => void;
  onMode: (mode: Mode) => void;
  onNew: (anchor: HTMLElement) => void;
  onPanel: (panel: Panel) => void;
  onRename: (anchor: HTMLElement) => void;
  panel: Panel | null;
  /** Everyone who is shown */
  people: OrgPerson[];
}

/** Which chart is open, what can be done with it, and saving. */
export function Head({chart, isNarrow, isPreview, mode, onAdd, onChart, onClose, onHighlight, onMenu, onMode, onNew, onPanel, onRename, panel, people}: HeadProps) {
  const {chart: open, charts, history, isAtRisk, isChanged, isSaving, name} = chart;
  const charts_ = (e: React.MouseEvent<HTMLElement>) => {
    const anchor = e.currentTarget;
    onMenu(
      e,
      [
        ...charts.map(each => ({checked: each === open, label: each === open ? name : each.name, onSelect: () => onChart(each)})),
        {kind: 'separator'},
        {Icon: Plus, label: 'New chart…', onSelect: () => onNew(anchor)},
        {kind: 'separator'},
        {Icon: Pencil, disabled: isPreview, label: 'Rename…', onSelect: () => onRename(anchor)},
        {Icon: Trash2, danger: true, disabled: isPreview, label: 'Delete this chart…', onSelect: () => void chart.removeChart()},
      ],
      'Your charts',
    );
  };
  const tool = (label: string, Icon: typeof Undo2, onClick: () => void, more: React.ButtonHTMLAttributes<HTMLButtonElement> = {}) =>
    isNarrow ? (
      <button aria-label={label} className={ui.iconBtn} data-tip={label} onClick={onClick} type="button" {...more}>
        <Icon />
      </button>
    ) : (
      <button className={`${ui.btn} ${styles.tool}`} onClick={onClick} type="button" {...more}>
        <Icon /> {label}
      </button>
    );
  // Only one thing at a time is green: while a draft is being made, that is in its panel
  const isMain = isAtRisk && !isPreview && panel !== 'draft';
  return (
    <header className={styles.head}>
      <h2>
        <Network />
        <button aria-haspopup="menu" className={`${ui.btn} ${styles.which}`} data-tip={isNarrow ? undefined : 'Your charts'} onClick={charts_} type="button">
          <span>{name}</span>
          <ChevronDown />
        </button>
      </h2>
      <p>{people.length > 0 && summaryOf(people)}</p>
      <div aria-label="Tools" className={styles.bar} role="toolbar">
        <fieldset disabled={isPreview}>
          <Segments
            label="Look or change"
            onChange={onMode}
            options={[
              {id: 'view', label: 'View'},
              {id: 'edit', label: 'Edit'},
            ]}
            value={mode}
          />
        </fieldset>
        <button aria-label="Undo" className={ui.iconBtn} data-tip="Undo" data-tip-keys="Ctrl Z" disabled={!history.length || isPreview} onClick={chart.undo} type="button">
          <Undo2 />
        </button>
        {tool('Add person', UserPlus, onAdd, {'aria-pressed': panel === 'add', disabled: isPreview})}
        {tool('Coverage', Layers, () => onPanel('coverage'), {'aria-pressed': panel === 'coverage'})}
        {tool('Draft with AI', Sparkles, () => onPanel('draft'), {'aria-pressed': panel === 'draft'})}
        {onHighlight && (
          <button aria-label="Highlight" className={ui.iconBtn} onClick={onHighlight} type="button">
            <Highlighter />
          </button>
        )}
      </div>
      <div className={styles.ends}>
        <button className={`${ui.btn} ${isMain ? ui.primary : ui.outline}`} data-tip={isNarrow || !isChanged ? undefined : 'Save this chart'} data-tip-keys="Ctrl S" disabled={!isChanged || isSaving || isPreview} onClick={() => void chart.save()} type="button">
          {!isChanged && <Check />}
          {isSaving ? 'Saving…' : isChanged ? 'Save' : 'Saved'}
        </button>
        <CloseButton onClose={onClose} />
      </div>
    </header>
  );
}

/** What can be made to stand out. Another click puts everyone back. */
export function MarksRow({highlight, marks, onHighlight}: {highlight: Highlight | null; marks: Marks; onHighlight: (next: Highlight | null) => void}) {
  const pill = (kind: Highlight['kind'], value: string, look: React.ReactNode) => (
    <button aria-pressed={isLit(highlight, kind, value)} key={`${kind} ${value}`} onClick={() => onHighlight(isLit(highlight, kind, value) ? null : {kind, value})} type="button">
      {look}
    </button>
  );
  return (
    <div aria-label="Highlight" className={styles.marks} role="toolbar">
      <span>Highlight</span>
      {marks.bundles.length > 0 && (
        <div>
          {marks.bundles.map(bundle =>
            pill('bundle', bundle, <Chip kind="bundle">{bundle}</Chip>),
          )}
        </div>
      )}
      {marks.lobs.length > 0 && (
        <div>
          {marks.lobs.map(lob =>
            pill('lob', lob, <Chip kind="lob">{lob}</Chip>),
          )}
        </div>
      )}
      {marks.tags.length > 0 && (
        <div>
          {marks.tags.map(({count, label, value}) =>
            pill(
              'tag',
              value,
              <Chip kind={value}>
                {label} <small>{count}</small>
              </Chip>,
            ),
          )}
        </div>
      )}
      {highlight && (
        <button className={styles.clear} onClick={() => onHighlight(null)} type="button">
          Clear
        </button>
      )}
    </div>
  );
}

/** Over a corner of the chart: how large it is, everybody's workload, and all of it as a picture. */
export function Sizes({canvas: {fit, step, zoom, zoomTo}, isDrawing, isWorkShown, onPicture, onWork}: {canvas: Canvas; isDrawing: boolean; isWorkShown: boolean; onPicture: () => void; onWork: () => void}) {
  const workLabel = isWorkShown ? 'Hide everybody’s workload' : 'Show everybody’s workload';
  return (
    <div aria-label="Size" className={styles.sizes} role="toolbar">
      <button aria-label={workLabel} aria-pressed={isWorkShown} className={ui.iconBtn} data-tip={workLabel} onClick={onWork} type="button">
        <ListChecks />
      </button>
      <hr />
      <button aria-label="Smaller" className={ui.iconBtn} data-tip="Smaller" disabled={zoom <= 0.4} onClick={() => step(-0.1)} type="button">
        <Minus />
      </button>
      <button aria-label={`${Math.round(zoom * 100)}%, back to normal size`} className={`${ui.btn} ${styles.percent}`} data-tip="Normal size" onClick={() => zoomTo(1)} type="button">
        {Math.round(zoom * 100)}%
      </button>
      <button aria-label="Larger" className={ui.iconBtn} data-tip="Larger" disabled={zoom >= 1.6} onClick={() => step(0.1)} type="button">
        <Plus />
      </button>
      <button className={ui.btn} data-tip="Fit the chart into the window" onClick={() => fit()} type="button">
        Fit
      </button>
      <hr />
      <button aria-label="Save as a picture" className={ui.iconBtn} data-tip="Save as a picture" disabled={isDrawing} onClick={onPicture} type="button">
        <ImageDown />
      </button>
    </div>
  );
}
