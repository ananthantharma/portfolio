import {randomUUID} from 'crypto';
import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {getServerSession} from 'next-auth';
import React from 'react';

import AccessDenied from '@/components/AccessDenied';
import NotesApp from '@/components/Notes/NotesApp';
import {ADMIN_EMAIL, authOptions} from '@/lib/auth';
import {readBadgeSettings} from '@/lib/badgeSettings';
import dbConnect from '@/lib/dbConnect';
import {findNote, inNotebook, inSection, listNotebooks, listPages, listSections} from '@/lib/notes/lists';
import {isNoteId, NOWHERE, Place, PLACE_COOKIE, unpackPlace} from '@/lib/notes/place';
import type {NotesPreload} from '@/lib/notes/preload';
import {readNoteStats} from '@/lib/notes/stats';
import {listTasks} from '@/lib/taskList';
import {readLinkable, readStaff, readTaskCategories, readTaskGroups} from '@/lib/taskLists';

export const dynamic = 'force-dynamic';

const idOf = (value: unknown) => {
  const id = value && typeof value === 'object' && '_id' in value ? (value as {_id: unknown})._id : value;
  return id ? String(id) : null;
};

/** What the browser would ask for first, started here so it arrives with the page. Nothing waits for it. */
async function startLoading(email: string, linked: string | null): Promise<NotesPreload> {
  const connected = dbConnect();
  // Plain data only; a part that fails is simply asked for again by the browser
  const send = async <T,>(read: () => Promise<unknown>): Promise<T | null> => {
    try {
      await connected;
      return JSON.parse(JSON.stringify(await read())) as T;
    } catch (error) {
      console.error('Notes: could not load ahead:', error);
      return null;
    }
  };

  let place: Place = unpackPlace(cookies().get(PLACE_COOKIE)?.value) || NOWHERE;
  let isMissing = false;
  let note: NotesPreload['note'] | null = null;
  if (linked) {
    // A link names only the note: where it lives decides which lists to load
    const found = await send<{_id: string; categoryId?: unknown; sectionId?: {_id: string; categoryId: string} | null} | false>(async () => (await findNote(email, linked)) || false);
    if (found) {
      place = {categoryId: idOf(found.sectionId ? found.sectionId.categoryId : found.categoryId), pageId: linked, sectionId: idOf(found.sectionId)};
      note = Promise.resolve(found as unknown as Awaited<NotesPreload['note']>);
    } else isMissing = found === false;
  }
  const {categoryId, pageId, sectionId} = place;
  const nothing = Promise.resolve(null);
  return {
    badges: send(() => readBadgeSettings(email)),
    categories: send(() => listNotebooks(email)),
    groups: send(() => readTaskGroups(email)),
    id: randomUUID(),
    links: send(() => readLinkable(email)),
    missing: isMissing || undefined,
    note: note || (pageId ? send(() => findNote(email, pageId)) : nothing),
    pages: sectionId ? send(() => listPages(email, inSection(email, sectionId), 'text')) : nothing,
    place,
    rootPages: categoryId ? send(() => listPages(email, inNotebook(email, categoryId), 'text')) : nothing,
    sections: categoryId ? send(() => listSections(email, categoryId)) : nothing,
    staff: send(() => readStaff(email)),
    stats: send(() => readNoteStats(email)),
    taskCategories: send(() => readTaskCategories(email)),
    tasks: send(() => listTasks(email)),
  };
}

export default async function NotesPage({searchParams}: {searchParams: {pageId?: string; view?: string}}) {
  const linked = isNoteId(searchParams.pageId) ? searchParams.pageId : null;
  const session = await getServerSession(authOptions);
  const user = session?.user as {email?: string | null; name?: string | null; notesEnabled?: boolean} | undefined;
  if (!user?.email) redirect(`/login?callbackUrl=${encodeURIComponent(linked ? `/notes?pageId=${linked}` : '/notes')}`);
  if (!user.notesEnabled) return <AccessDenied message="Access Denied. You do not have permission to access Notes. Please contact Ananthan." />;
  return <NotesApp isAdmin={user.email === ADMIN_EMAIL} preload={await startLoading(user.email, linked)} user={{email: user.email, name: user.name || ''}} />;
}
