import {RefObject, useEffect, useRef, useState, useSyncExternalStore} from 'react';

import type {INotePage} from '@/models/NotePage';

import type {RichTextHandle} from '../RichTextEditor';
import {notify} from '../shell/feedback';
import {patience} from '../shell/unsaved';
import {openNoteStore, SaveBody} from './noteStore';

/** Sends a change to a note. Resolves to the note as it is stored now. */
export async function sendNote(pageId: string, change: SaveBody | {title: string}, leaving = false) {
  const body = JSON.stringify(change);
  const res = await fetch(`/api/notes/pages/${pageId}`, {body, headers: {'Content-Type': 'application/json'}, keepalive: leaving, method: 'PATCH', signal: leaving ? undefined : patience(body)});
  const answer = await res.json().catch(() => null);
  return {data: answer?.data as INotePage | undefined, status: res.status};
}

/** Something that was left isn't saved, or (`why` is null) it is after all. */
export function sayUnsaved(name: string | undefined, why: string | null, open?: () => void) {
  const what = `“${name?.trim() || 'Untitled'}”`;
  if (why) notify(`${what}: ${why}`, {action: open && {label: 'Open', run: open}, tone: 'error'});
  else notify(`${what} is saved now.`);
}

/**
 * The tabs of the open note and their saving. What the text field still holds is saved when the note closes.
 * `open` opens it again, for when that didn't work.
 */
export function useNoteStore(page: INotePage, text: RefObject<RichTextHandle>, onSaved: (page: INotePage) => void, open?: () => void) {
  const last = useRef({name: page.title, open});
  last.current = {name: page.title, open};
  const [store] = useState(() =>
    openNoteStore(page, {
      onSaved,
      onStuck: why => sayUnsaved(last.current.name, why, last.current.open),
      send: (body, leaving) => sendNote(String(page._id), body, leaving),
    }),
  );
  const snapshot = useSyncExternalStore(store.subscribe, store.read, store.read);
  // (Closing: the editor hands over its last words just after the store hears of it)
  useEffect(() => store.join(() => text.current?.flush()), [store, text]);
  // It may be the one of a note that was open already
  const [first] = useState(page);
  useEffect(() => store.receive(first), [first, store]);
  return {snapshot, store};
}
