'use client';
import {useCallback, useMemo, useRef, useState} from 'react';

import {putBack, useRemoval} from '../shell/useRemoval';
import {fileName, nameFor, saveFile} from './save';
import type {Recorded} from './useRecorder';

export interface Take extends Recorded {
  id: string;
  name: string;
  /** The file it was saved as */
  savedAs: string | null;
}

/** The finished recordings. Until they are saved or discarded, they stay here. */
export function useTakes() {
  const [takes, setTakes] = useState<Take[]>([]);
  const [shownId, setShownId] = useState<string | null>(null);
  const isSaving = useRef(false);

  const {remove} = useRemoval<Take>('recordings', {
    onBack: gone => {
      setTakes(now => putBack(now, gone));
      setShownId(gone[0].item.id);
    },
    send: async () => undefined,
  });
  const change = useCallback((id: string, with_: Partial<Take>) => setTakes(now => now.map(take => (take.id === id ? {...take, ...with_} : take))), []);

  const add = useCallback((recorded: Recorded) => {
    const id = `take-${recorded.startedAt.getTime()}`;
    setTakes(now => [...now, {...recorded, id, name: nameFor(recorded.startedAt), savedAs: null}]);
    setShownId(id);
  }, []);
  /** Makes room for the next one: what is saved can go. */
  const leave = useCallback(() => {
    setTakes(now => now.filter(take => !take.savedAs));
    setShownId(null);
  }, []);
  const discard = (take: Take) => {
    setTakes(now => now.filter(each => each.id !== take.id));
    setShownId(null);
    if (!take.savedAs) remove([{at: takes.indexOf(take), item: take}], [take.id], 'Recording discarded');
  };
  /** Returns the file's name, or null when the question where to put it was cancelled. */
  const save = async (take: Take) => {
    if (isSaving.current) return null;
    isSaving.current = true;
    try {
      const file = await saveFile(take.blob, fileName(take.name, take.startedAt));
      if (file) change(take.id, {savedAs: file});
      return file;
    } finally {
      isSaving.current = false;
    }
  };

  const unsaved = useMemo(() => takes.filter(take => !take.savedAs), [takes]);
  return {add, change, discard, leave, save, show: setShownId, shown: takes.find(take => take.id === shownId) || null, unsaved};
}
