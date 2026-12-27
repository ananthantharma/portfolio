'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one form */
import {Sparkles, X} from 'lucide-react';
import React from 'react';

import {MODEL_OPTIONS} from '../ai/ask';
import lib from '../shell/library.module.css';
import Segments from '../shell/Segments';
import ui from '../shell/ui.module.css';
import {useMedia} from '../useMedia';
import styles from './OrgChart.module.css';
import {plural} from './people';
import type {Draft} from './useDraft';

const KINDS = {added: 'New', changed: 'Changed', removed: 'Taken off'};
const EXAMPLE = 'Milo joins Priya’s team on 6 January as a buyer and takes Telecom over from Nora.\nTheo hands the software renewals to Milo.\nNora helps with Wealth.';

/** Makes a new version of the chart from pasted text, to look at before it is applied. */
export default function DraftPanel({draft, onApply, onClose}: {draft: Draft; onApply: () => void; onClose: () => void}) {
  const {discard, error, isBusy, isFresh, proposal, run, setIsFresh, setText, stop, text} = draft;
  const isTouch = useMedia('(pointer: coarse)');
  const isReady = !!text.trim() && !isBusy;
  return (
    <aside aria-label="Draft with AI" className={`${lib.pane} ${styles.panel}`}>
      <header>
        <h3>Draft with AI</h3>
        <button aria-label="Close this" className={ui.iconBtn} data-tip="Close" data-tip-keys="Esc" onClick={onClose} type="button">
          <X />
        </button>
      </header>
      <div className={lib.fields}>
        <label className={styles.paste}>
          <span>Team list, notes or an email</span>
          <textarea
            autoFocus={!isTouch}
            className={ui.field}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => {
              if (e.key !== 'Enter' || (!e.ctrlKey && !e.metaKey) || !isReady) return;
              e.preventDefault();
              void run();
            }}
            placeholder={EXAMPLE}
            value={text}
          />
        </label>
        <Segments
          className={styles.wide}
          label="What to do with this chart"
          onChange={id => setIsFresh(id === 'fresh')}
          options={[
            {id: 'update', label: 'Update this chart'},
            {id: 'fresh', label: 'Start from scratch'},
          ]}
          value={isFresh ? 'fresh' : 'update'}
        />
        {isBusy ? (
          <div className={styles.busy} role="status">
            <i /> Drafting. This can take half a minute.
            <button className={ui.btn} onClick={stop} type="button">
              Stop
            </button>
          </div>
        ) : (
          <button className={`${ui.btn} ${proposal ? ui.outline : ui.primary} ${styles.draw}`} data-tip={isTouch ? undefined : 'Draft'} data-tip-keys="Ctrl Enter" disabled={!isReady} onClick={() => void run()} type="button">
            <Sparkles /> {proposal ? 'Draft again' : 'Draft the chart'}
          </button>
        )}
        {error && (
          <p className={styles.wrong} role="alert">
            {error}
          </p>
        )}
        {proposal ? (
          <section className={styles.changes}>
            <h4>{proposal.changes.length ? plural(proposal.changes.length, 'change') : 'Nothing would change'}</h4>
            <ul>
              {proposal.changes.map(({detail, id, kind, name}) => (
                <li key={`${kind} ${id}`}>
                  <span data-kind={kind}>{KINDS[kind]}</span>
                  <p>
                    <b>{name}</b>
                    {detail && <> {detail}</>}
                  </p>
                </li>
              ))}
            </ul>
            {proposal.model && <small>Drafted with {MODEL_OPTIONS.find(m => m.id === proposal.model)?.label || proposal.model}.</small>}
          </section>
        ) : (
          <p className={styles.hint}>Names are matched to your People notebooks. You see the changes on the chart first; nothing is applied until you say so.</p>
        )}
      </div>
      {proposal && (
        <footer>
          <span />
          <button className={ui.btn} onClick={discard} type="button">
            Discard
          </button>
          <button className={`${ui.btn} ${ui.primary}`} onClick={onApply} type="button">
            Apply
          </button>
        </footer>
      )}
    </aside>
  );
}
