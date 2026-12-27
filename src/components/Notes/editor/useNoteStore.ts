import {RefObject, useEffect, useState, useSyncExternalStore} from 'react';

import type {INotePage} from '@/models/NotePage';

import type {RichTextHandle} from '../RichTextEditor';
import {openNoteStore, SaveBody} from './noteStore';

/** Sends a change to a note. Resolves to the note as it is stored now. */
export async function sendNote(pageId: string, body: SaveBody | {title: string}, leaving = false) {
  const res = await fetch(`/api/notes/pages/${pageId}`, {body: JSON.stringify(body), headers: {'Content-Type': 'application/json'}, keepalive: leaving, method: 'PATCH'});
  const answer = await res.json().catch(() => null);
  return {data: answer?.data as INotePage | undefined, status: res.status};
}

/** The tabs of the open note and their saving. What the text field still holds is saved when the note closes. */
export function useNoteStore(page: INotePage, text: RefObject<RichTextHandle>, onSaved: (page: INotePage) => void) {
  const [store] = useState(() => openNoteStore(page, {onSaved, send: (body, leaving) => sendNote(String(page._id), body, leaving)}));
  const snapshot = useSyncExternalStore(store.subscribe, store.read, store.read);
  useEffect(() => {
    store.collect = () => text.current?.flush();
    store.open();
    return () => {
      // The editor hands over its last words while it closes, just before this
      store.collect = null;
      void store.close();
    };
  }, [store, text]);
  return {snapshot, store};
}
