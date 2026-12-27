'use client';
import {useCallback, useEffect, useState} from 'react';

import {useRun} from '../ai/ask';
import {chartApi} from './chartApi';
import {diffPeople, type OrgChange, type OrgPerson} from './types';
import type {Chart} from './useChart';

export interface Proposal {
  changes: OrgChange[];
  model?: string;
  people: OrgPerson[];
  summary: string;
}
// What was pasted is still there when the window is opened again
const kept = {text: ''};

/** A new version of the chart, drafted from pasted text. It is only shown until it is applied. */
export function useDraft({commit, now, opening}: Chart) {
  const [text, setText] = useState(kept.text);
  const [isFresh, setIsFresh] = useState(false);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const {error, isBusy, start, stop} = useRun();
  useEffect(() => {
    kept.text = text;
  }, [text]);
  // An answer about one chart doesn't belong on another
  useEffect(
    () => () => {
      stop();
      setProposal(null);
    },
    [opening, stop],
  );
  const run = useCallback(
    () =>
      start('Drafting', async signal => {
        const {model, people, summary} = await chartApi.draft({isFresh, people: now.current.people, signal, text});
        // Compared with the chart as it is now: it may have been changed while waiting
        if (!signal.aborted) setProposal({changes: diffPeople(now.current.people, people), model, people, summary});
      }),
    [isFresh, now, start, text],
  );
  const discard = useCallback(() => setProposal(null), []);
  const apply = useCallback(() => {
    if (!proposal) return;
    commit(() => proposal.people);
    setProposal(null);
    setText('');
  }, [commit, proposal]);
  return {apply, discard, error, isBusy, isFresh, proposal, run, setIsFresh, setText, stop, text};
}
export type Draft = ReturnType<typeof useDraft>;
