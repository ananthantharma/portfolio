'use client';
import {useCallback, useEffect, useRef, useState} from 'react';

import {putBack, useRemoval} from '../shell/useRemoval';
import type {Contact, ContactDraft} from './people';

const words = (cause: unknown) => (cause instanceof TypeError ? 'You seem to be offline. Try again.' : cause instanceof Error ? cause.message : 'Something went wrong. Try again.');

async function ask<T>(method: 'DELETE' | 'GET' | 'POST' | 'PUT', path = '', body?: unknown, keepalive = false): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/contacts${path}`, {body: body ? JSON.stringify(body) : undefined, headers: body ? {'Content-Type': 'application/json'} : undefined, keepalive, method});
  } catch (cause) {
    throw new Error(words(cause));
  }
  const answer = await res.json().catch(() => null);
  if (!res.ok || !answer?.data) throw new Error(answer?.error || 'The server didn’t answer. Try again.');
  return answer.data as T;
}

/** Makes a contact, or changes one. Throws with what went wrong. */
export const saveContact = (id: string | null, fields: Partial<ContactDraft>) => (id ? ask<Contact>('PUT', `/${id}`, fields) : ask<Contact>('POST', '', fields));

/** Everyone in Contacts. What is changed here shows at once. */
export function useContacts(isOpen: boolean) {
  const [items, setItems] = useState<Contact[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = useRef<Contact[]>([]);
  now.current = items || [];

  // Counts what was changed here, so a list that was asked for before a change can't undo it
  const changes = useRef(0);
  const put = useCallback((change: (all: Contact[]) => Contact[]) => {
    changes.current += 1;
    setItems(all => change(all || []));
  }, []);
  const {isGone, remove: removeSoon} = useRemoval<Contact>('contacts', {
    onBack: gone => put(all => putBack(all, gone)),
    send: (ids, isLeaving) => Promise.all(ids.map(id => ask('DELETE', `/${id}`, undefined, isLeaving))),
  });

  const load = useCallback(async () => {
    try {
      for (let at = -1; at !== changes.current; ) {
        at = changes.current;
        const list = await ask<Contact[]>('GET');
        if (at === changes.current) setItems(list.filter(c => !isGone(c._id)));
      }
      setError(null);
    } catch (cause) {
      setError(words(cause));
    }
  }, [isGone]);
  useEffect(() => {
    if (isOpen) void load();
  }, [isOpen, load]);

  const save = useCallback(
    async (id: string | null, fields: Partial<ContactDraft>) => {
      const saved = await saveContact(id, fields);
      put(all => (id ? all.map(c => (c._id === id ? saved : c)) : [...all, saved]));
      return saved;
    },
    [put],
  );
  const remove = useCallback(
    (contact: Contact) => {
      const at = now.current.findIndex(c => c._id === contact._id);
      if (at < 0) return;
      put(all => all.filter(c => c._id !== contact._id));
      removeSoon([{at, item: contact}], [contact._id], `Deleted ${contact.name}`);
    },
    [put, removeSoon],
  );
  return {error, items, load, remove, save};
}
