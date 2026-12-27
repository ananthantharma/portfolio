'use client';
import {useEffect, useSyncExternalStore} from 'react';

import {openProfile} from './profileStore';

export type {ProfileStore} from './profileStore';

/** Everything saved with a vendor, project or person, and what can be done with it. */
export function useProfile(sectionId: string) {
  const store = openProfile(sectionId);
  const {error, profile, version} = useSyncExternalStore(store.subscribe, store.get, store.get);
  useEffect(() => void store.load(), [store]);
  return {error, profile, store, version};
}
