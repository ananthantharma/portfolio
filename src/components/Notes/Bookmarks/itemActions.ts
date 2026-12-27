'use client';
import {ArrowDownToLine, ArrowUpRight, Copy, FileText, Hash, Image as ImageIcon, Paperclip, Pencil, Star, Trash2} from 'lucide-react';

import {type Bm, filesOf, hasLink, hrefOf, readClipboard} from '@/lib/bookmarksClient';
import {downloadFromDrive} from '@/lib/driveTransfer';

import {notify} from '../shell/feedback';
import type {MenuEntry} from '../shell/Menu';
import {hrefFor} from './Item';
import {type Bookmarks, type Brought, words} from './useBookmarks';

export const copyText = (text: string, done: string) =>
  navigator.clipboard
    .writeText(text)
    .then(() => notify(done))
    .catch(() => notify('It couldn’t be copied.', {tone: 'error'}));

/** Saves what is on the clipboard. `bring` answers whether there was anything to save. */
export async function bringClipboard(bring: (got: Brought) => boolean) {
  try {
    if (!bring(await readClipboard())) notify('There is no link or picture on the clipboard.', {tone: 'error'});
  } catch {
    notify('The browser didn’t allow it. Press Ctrl+V instead.', {tone: 'error'});
  }
}

interface Ways {
  /** Asks for files to add to it */
  attach: (b: Bm) => void;
  edit: (b: Bm) => void;
  remove: (b: Bm) => void;
  /** Shows a picture large */
  show: (b: Bm) => void;
}
/** What can be done with one saved thing, in the Bookmarks window and on the page it is saved to. */
export function itemActions(actions: Bookmarks, {attach, edit, remove, show}: Ways) {
  const open = (b: Bm) => {
    const href = hrefFor(b);
    if (b.kind === 'image') show(b);
    else if (href) {
      window.open(href, '_blank', 'noopener,noreferrer');
      actions.markOpened(b);
    } else edit(b);
  };
  const download = async (b: Bm) => {
    try {
      const {id, mimeType, name} = filesOf(b)[0];
      await downloadFromDrive({id, mimeType, name});
      actions.markOpened(b);
    } catch (cause) {
      notify(words(cause), {tone: 'error'});
    }
  };
  const star = (b: Bm) => void actions.save(b, {favorite: !b.favorite});
  /** Its menu. `places`: where else it can go; `last`: before "Delete". */
  const menuOf = (b: Bm, places: MenuEntry[], last: MenuEntry[] = []): MenuEntry[] => {
    const isPicture = b.kind === 'image';
    return [
      {Icon: isPicture ? ImageIcon : ArrowUpRight, label: isPicture ? 'View' : 'Open', onSelect: () => open(b)},
      hasLink(b) && {Icon: Copy, label: 'Copy link', onSelect: () => void copyText(hrefOf(b.url), 'Link copied')},
      hasLink(b) && {Icon: Hash, label: 'Copy as Markdown', onSelect: () => void copyText(`[${b.title}](${hrefOf(b.url)})`, 'Copied as a Markdown link')},
      !!b.description?.trim() && {Icon: FileText, label: 'Copy the description', onSelect: () => void copyText(b.description.trim(), 'Description copied')},
      filesOf(b).length > 0 && {Icon: ArrowDownToLine, label: 'Download', onSelect: () => void download(b)},
      {kind: 'separator'},
      {Icon: Pencil, label: 'Edit', onSelect: () => edit(b)},
      {Icon: Star, label: b.favorite ? 'Remove from favourites' : 'Add to favourites', onSelect: () => star(b)},
      ...places,
      !isPicture && {Icon: Paperclip, label: 'Attach files…', onSelect: () => attach(b)},
      {Icon: Copy, label: 'Duplicate', onSelect: () => actions.duplicate(b)},
      ...last,
      {kind: 'separator'},
      {danger: true, Icon: Trash2, label: 'Delete', onSelect: () => remove(b)},
    ];
  };
  return {menuOf, open, star};
}
