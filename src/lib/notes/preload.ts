import type {BadgeSettings} from '@/components/Notes/BadgeSettingsContext';
import type {NoteStats} from '@/components/Notes/openTasks';
import type {StaffMember, TaskGroupOption, VendorOption} from '@/components/Tasks/TaskExtras';
import type {TaskCategory, TaskList} from '@/components/Tasks/types';
import type {INoteCategory} from '@/models/NoteCategory';
import type {INotePage} from '@/models/NotePage';
import type {INoteSection} from '@/models/NoteSection';

import type {Place} from './place';

/** What the page needs first, by name. */
interface Parts {
  /** The colours of the to-do dots */
  badges: BadgeSettings;
  categories: INoteCategory[];
  groups: TaskGroupOption[];
  /** The vendors, projects and people a task can be linked to */
  links: VendorOption[];
  note: INotePage;
  pages: INotePage[];
  rootPages: INotePage[];
  sections: INoteSection[];
  staff: StaffMember[];
  stats: NoteStats;
  taskCategories: TaskCategory[];
  tasks: TaskList;
}
type Part = keyof Parts;
const PARTS: Part[] = ['badges', 'categories', 'groups', 'links', 'note', 'pages', 'rootPages', 'sections', 'staff', 'stats', 'taskCategories', 'tasks'];

/**
 * What the server sends along with the notes page, still loading when the page starts to show.
 * Any part can be null (it failed, or there was nothing to load): the browser then asks for it.
 */
export type NotesPreload = {[P in Part]: Promise<Parts[P] | null>} & {
  /** Tells one page load from another, so a list is never used twice */
  id: string;
  /** The address named a note that isn't there any more */
  missing?: boolean;
  /** Where the lists belong; from the address or the cookie */
  place: Place;
};

/** The parts that were there when the page was drawn. */
export type Arrived = {[P in Part]?: Parts[P] | null};
/** One part: here, or still on its way. */
export interface Sent<T> {
  here?: T | null;
  later?: Promise<T | null>;
}

/** What has arrived after at most `patience` ms. A part that breaks on the way counts as nothing. */
export async function arrivedIn(preload: NotesPreload, patience: number): Promise<Arrived> {
  const found: Record<string, unknown> = {};
  const all = PARTS.map(part =>
    // React hands these over as something with a `then`, not as real promises
    Promise.resolve<unknown>(preload[part]).then(
      value => {
        found[part] = value;
      },
      () => {
        found[part] = null;
      },
    ),
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all(all),
    new Promise<void>(resolve => {
      timer = setTimeout(resolve, patience);
    }),
  ]);
  clearTimeout(timer);
  return {...found} as Arrived;
}

/**
 * Null, a moment after the whole page has been received. What isn't here by then was lost (the server stopped
 * halfway), and React would let it wait forever.
 */
const lost = () =>
  new Promise<null>(resolve => {
    const soon = () => setTimeout(resolve, 1000, null);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', soon, {once: true});
    else soon();
  });

export function sentPart<P extends Part>(preload: NotesPreload | undefined, arrived: Arrived, part: P): Sent<Parts[P]> {
  if (!preload) return {};
  if (part in arrived) return {here: arrived[part] as Parts[P] | null};
  return {later: Promise.race([Promise.resolve(preload[part] as Promise<Parts[P] | null>).catch(() => null), lost()])};
}
