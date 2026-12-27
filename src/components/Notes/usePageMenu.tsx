'use client';
import {
  EyeIcon,
  EyeSlashIcon,
  FolderArrowDownIcon,
  LinkIcon,
  PencilSquareIcon,
  QueueListIcon,
  StarIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import {arrayMove} from '@dnd-kit/sortable';
import {ArrowDown, ArrowUp, Pin, PinOff} from 'lucide-react';
import React, {useCallback, useState} from 'react';

import {notify} from './shell/feedback';
import ItemEditor from './shell/ItemEditor';
import {Menu, MenuEntry, useMenu} from './shell/Menu';
import {idOf, NotesActions, PageEntry} from './useNotes';

/** Pinned pages first, then the rest in your order; pages grouped under another come with it. */
export function treeOf(pages: PageEntry[]) {
  const ids = new Set(pages.map(page => String(page._id)));
  const children: Record<string, PageEntry[]> = {};
  const roots: PageEntry[] = [];
  pages.forEach(page => {
    const parent = idOf(page.parentPageId);
    // A page whose parent was moved or deleted stands on its own again
    if (parent && ids.has(parent) && parent !== page._id) (children[parent] = children[parent] || []).push(page);
    else roots.push(page);
  });
  return {children, others: roots.filter(page => !page.isPinned), pinned: roots.filter(page => page.isPinned), roots};
}

/** The list with one top-level page put in another's place (pages grouped under others go last). */
export function withPageMoved(pages: PageEntry[], pageId: string, targetId: string) {
  const {roots} = treeOf(pages);
  const from = roots.findIndex(page => page._id === pageId);
  const to = roots.findIndex(page => page._id === targetId);
  if (from === -1 || to === -1) return null;
  const rootIds = new Set(roots.map(page => page._id));
  return [...arrayMove(roots, from, to), ...pages.filter(page => !rootIds.has(page._id))];
}

export function copyNoteLink(id: string) {
  navigator.clipboard
    .writeText(`${window.location.origin}/notes?pageId=${id}`)
    .then(() => notify('Link copied'))
    .catch(() => notify('The link couldn’t be copied.', {tone: 'error'}));
}

interface MenuContext {
  /** Every page of the list it is in: for "Group under" and "Move up" */
  around: PageEntry[];
  /** More entries, after Rename */
  extra?: MenuEntry[];
  /** Leaves out Move up and Move down (the list shows another order) */
  isSorted?: boolean;
  onGrouped?: (parentId: string) => void;
}

/** Everything you can do with a page, the same wherever the page is listed. */
export function usePageMenu({actions, notebookId, onMovePage}: {actions: NotesActions; notebookId: string; onMovePage: (page: PageEntry) => void}) {
  const {anchor, menu, open} = useMenu();
  const [openId, setOpenId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{anchor: HTMLElement; page: PageEntry} | null>(null);
  const [grouping, setGrouping] = useState<{anchor: HTMLElement; around: PageEntry[]; onGrouped?: (parentId: string) => void; page: PageEntry} | null>(null);

  const openPageMenu = useCallback(
    (event: React.MouseEvent, page: PageEntry, {around, extra = [], isSorted = false, onGrouped}: MenuContext) => {
      const id = String(page._id);
      const title = page.title || 'Untitled';
      const target = event.currentTarget as HTMLElement;
      const sectionId = idOf(page.sectionId);
      const {others} = treeOf(around);
      const at = isSorted ? -1 : others.findIndex(other => other._id === id);
      const reorder = (targetId: unknown) => {
        const next = withPageMoved(around, id, String(targetId));
        if (next) void (sectionId ? actions.reorderPages(sectionId, next) : actions.reorderRootPages(notebookId, next));
      };
      const entries: MenuEntry[] = [
        {label: page.isPinned ? 'Unpin' : 'Pin to the top', Icon: page.isPinned ? PinOff : Pin, onSelect: () => void actions.updatePage(id, {isPinned: !page.isPinned})},
        {label: page.isStarred ? 'Remove the star' : 'Star', Icon: StarIcon, onSelect: () => void actions.updatePage(id, {isStarred: !page.isStarred})},
        {label: 'Rename, icon and colour', Icon: PencilSquareIcon, onSelect: () => setRenaming({anchor: target, page})},
        ...extra,
        {label: 'Move to…', Icon: FolderArrowDownIcon, onSelect: () => onMovePage(page)},
        !!sectionId && {label: 'Group under a page…', Icon: QueueListIcon, onSelect: () => setGrouping({anchor: target, around, onGrouped, page})},
        {label: page.isInactive ? 'Mark active' : 'Mark inactive', Icon: page.isInactive ? EyeIcon : EyeSlashIcon, onSelect: () => void actions.updatePage(id, {isInactive: !page.isInactive})},
        {label: 'Copy link', Icon: LinkIcon, onSelect: () => copyNoteLink(id)},
        at !== -1 && others.length > 1 && {kind: 'separator'},
        at > 0 && {label: 'Move up', Icon: ArrowUp, onSelect: () => reorder(others[at - 1]._id)},
        at !== -1 && at < others.length - 1 && {label: 'Move down', Icon: ArrowDown, onSelect: () => reorder(others[at + 1]._id)},
        {kind: 'separator'},
        {label: 'Delete', Icon: TrashIcon, danger: true, onSelect: () => void actions.removePage(page)},
      ];
      setOpenId(id);
      open(event, entries, `Options for ${title}`);
    },
    [actions, notebookId, onMovePage, open],
  );

  const elements = (
    <>
      {menu}
      {grouping && (
        <Menu
          anchor={grouping.anchor}
          entries={[
            {kind: 'heading', label: 'Group under'},
            {checked: !idOf(grouping.page.parentPageId), label: 'No page (on its own)', onSelect: () => void actions.updatePage(String(grouping.page._id), {parentPageId: null})},
            {kind: 'separator'},
            // One level deep: only pages that stand on their own can hold others
            ...treeOf(grouping.around)
              .roots.filter(page => page._id !== grouping.page._id)
              .map(page => ({
                checked: idOf(grouping.page.parentPageId) === page._id,
                label: page.title || 'Untitled',
                onSelect: () => {
                  grouping.onGrouped?.(String(page._id));
                  void actions.updatePage(String(grouping.page._id), {parentPageId: String(page._id)});
                },
              })),
          ]}
          label="Group under a page"
          onClose={() => setGrouping(null)}
          width={260}
        />
      )}
      {renaming && (
        <ItemEditor
          anchor={renaming.anchor}
          initial={{color: renaming.page.color || '#000000', icon: renaming.page.icon || 'FileText', image: renaming.page.image || null, name: renaming.page.title}}
          maxLength={100}
          onClose={() => setRenaming(null)}
          onSubmit={({color, icon, image, name}) => void actions.updatePage(String(renaming.page._id), {color, icon, image, title: name})}
          placeholder="Page title"
          submitLabel="Save"
          title="Edit page"
        />
      )}
    </>
  );
  return {elements, openId: anchor ? openId : null, openPageMenu};
}
