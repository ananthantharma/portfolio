import type {INoteCategory} from '@/models/NoteCategory';
import type {INotePage} from '@/models/NotePage';
import type {INoteSection} from '@/models/NoteSection';

import type {Place} from './place';

/**
 * What the server sends along with the notes page, still loading when the page starts to show.
 * Any part can be null (it failed, or there was nothing to load): the browser then asks for it.
 */
export interface NotesPreload {
  categories: Promise<INoteCategory[] | null>;
  /** Tells one page load from another, so a list is never used twice */
  id: string;
  note: Promise<INotePage | null>;
  pages: Promise<INotePage[] | null>;
  /** Where the lists belong; from the address or the cookie */
  place: Place;
  /** The address named a note that isn't there any more */
  missing?: boolean;
  rootPages: Promise<INotePage[] | null>;
  sections: Promise<INoteSection[] | null>;
}
