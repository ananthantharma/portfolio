'use client';
/* eslint-disable react-memo/require-usememo -- drawn again only when the bookmark itself changes */
import {Check, Copy, MoreHorizontal, Pencil, Star} from 'lucide-react';
import React, {useState} from 'react';

import {addedAt, type Bm, coverOf, domainOf, dotOf, filesOf, hasLink, hrefOf, sizeOf} from '@/lib/bookmarksClient';
import {driveViewPath} from '@/lib/driveFiles';

import {linkIcon, type VendorOption} from '../../Tasks/TaskExtras';
import {timeAgo} from '../shell/time';
import ui from '../shell/ui.module.css';
import styles from './Bookmarks.module.css';
import {Cover, SiteIcon} from './parts';
import {plural} from './useBookmarks';

export type Layout = 'cards' | 'headlines' | 'list' | 'moodboard';
export interface ItemActions {
  attach: (b: Bm, files: File[]) => void;
  choose?: (b: Bm, isRange: boolean) => void;
  copy: (b: Bm) => void;
  edit: (b: Bm) => void;
  menu: (e: React.MouseEvent, b: Bm) => void;
  open: (b: Bm) => void;
  opened: (b: Bm) => void;
  show?: (view: `page:${string}` | `tag:${string}`) => void;
  star: (b: Bm) => void;
}

/** Where it is from: the site, the size of the picture, or its files. */
export function sourceOf(b: Bm) {
  if (b.kind === 'image') return b.width && b.height ? `${b.width} × ${b.height}` : 'Picture';
  if (hasLink(b)) return b.siteName || domainOf(b.url);
  const files = filesOf(b);
  return files.length === 1 ? sizeOf(files[0].size) || 'File' : plural(files.length, 'file');
}
/** Where a click goes. A picture has no address of its own: it opens in the viewer. */
export function hrefFor(b: Bm) {
  if (hasLink(b)) return hrefOf(b.url);
  const file = filesOf(b)[0];
  return b.kind !== 'image' && file ? driveViewPath(file.id) : undefined;
}

interface Props {
  b: Bm;
  isChoosing?: boolean;
  isChosen?: boolean;
  /** Listed on the page it is saved to: nothing is selected there, and its collection goes without saying */
  isOnPage?: boolean;
  isTouch: boolean;
  layout: Layout;
  on: ItemActions;
  /** The page it is saved to, when that is worth saying */
  page?: VendorOption;
  progress?: number;
}

/** One saved thing, in any of the four layouts. */
const Item = React.memo(function Item({b, isChoosing = false, isChosen = false, isOnPage = false, isTouch, layout, on, page, progress}: Props) {
  const [isOver, setIsOver] = useState(false);
  const isRow = layout === 'list' || layout === 'headlines';
  const takesFiles = !b.pending && b.kind !== 'image';
  const href = hrefFor(b);
  const about = b.description?.trim().toLowerCase() === b.title.trim().toLowerCase() ? '' : b.description?.trim();
  const when = timeAgo(b.lastOpenedAt || addedAt(b));
  const PageIcon = page && linkIcon(page.kind);

  const title = b.pending ? (
    <span className={styles.title}>{b.title}</span>
  ) : href ? (
    <a className={styles.title} data-main draggable={false} href={href} onAuxClick={e => e.button === 1 && on.opened(b)} rel="noopener noreferrer" target="_blank" title={b.title}>
      {b.title}
    </a>
  ) : (
    <button className={styles.title} data-main title={b.title} type="button">
      {b.title}
    </button>
  );
  const star = b.favorite && <Star aria-label="Favourite" className={styles.star} role="img" />;
  // Under a finger these would be too small to hit: there they only tell
  const chip = (what: `page:${string}` | `tag:${string}`, className: string | undefined, content: React.ReactNode, tip?: string) =>
    isTouch ? (
      <span className={className} key={what}>
        {content}
      </span>
    ) : (
      <button className={className} data-tip={tip} key={what} onClick={() => on.show?.(what)} type="button">
        {content}
      </button>
    );
  const pageChip =
    page &&
    PageIcon &&
    chip(
      `page:${page._id}`,
      styles.page,
      <>
        <PageIcon data-kind={page.kind} />
        <span>{page.name}</span>
      </>,
      'Show what is saved to this page',
    );
  const small = `${ui.iconBtn} ${ui.small}`;
  const tools = !b.pending && (
    <div className={styles.tools}>
      {!isTouch && (
        <>
          <button aria-label={b.favorite ? 'Remove from favourites' : 'Add to favourites'} className={small} data-tip={b.favorite ? 'Remove from favourites' : 'Add to favourites'} onClick={() => on.star(b)} type="button">
            <Star className={b.favorite ? styles.star : undefined} />
          </button>
          {hasLink(b) && (
            <button aria-label="Copy link" className={small} data-tip="Copy link" onClick={() => on.copy(b)} type="button">
              <Copy />
            </button>
          )}
          <button aria-label="Edit" className={small} data-tip="Edit" onClick={() => on.edit(b)} type="button">
            <Pencil />
          </button>
        </>
      )}
      <button aria-label={`More for ${b.title}`} className={small} data-tip={isTouch ? undefined : 'More'} onClick={e => on.menu(e, b)} type="button">
        <MoreHorizontal />
      </button>
    </div>
  );
  const check = !isOnPage && !b.pending && (!isTouch || isChoosing) && (
    <button aria-checked={isChosen} aria-label={`Select ${b.title}`} className={styles.check} onClick={e => on.choose?.(b, e.shiftKey)} role="checkbox" type="button">
      <Check />
    </button>
  );
  const body = {
    cards: () => (
      <>
        <Cover b={b} progress={progress} />
        <div className={styles.text}>
          {title}
          {about && <p>{about}</p>}
          {(!!pageChip || !!b.tags?.length) && <div className={styles.tags}>{pageChip}{b.tags?.slice(0, 4).map(tag => chip(`tag:${tag}`, undefined, `#${tag}`))}</div>}
          <footer>
            {hasLink(b) && <SiteIcon b={b} size={14} />}
            <span>{sourceOf(b)}</span>
            <time>{when}</time>
          </footer>
        </div>
      </>
    ),
    headlines: () => (
      <>
        <span className={styles.mark}>
          <SiteIcon b={b} size={16} />
        </span>
        {title}
        {star}
        <span className={styles.source}>{b.pending ? 'Saving…' : sourceOf(b)}</span>
        <time>{when}</time>
      </>
    ),
    list: () => (
      <>
        {coverOf(b) || b.pending ? <Cover b={b} className={styles.thumb} progress={progress} /> : (
          <span className={styles.thumb}>
            <SiteIcon b={b} size={20} />
          </span>
        )}
        {title}
        {star}
        <span className={styles.source}>
          {sourceOf(b)}
          {about && <span>{about}</span>}
        </span>
        {pageChip}
        {!isOnPage && (
          <span className={styles.shelf}>
            <i style={{background: dotOf(b.category || 'Other')}} />
            <span>{b.category}</span>
          </span>
        )}
        <time>{when}</time>
      </>
    ),
    moodboard: () => (
      <>
        <Cover b={b} natural progress={progress} />
        {b.kind === 'image' ? (
          <button aria-label={b.title} className={styles.whole} data-main data-tip={b.title} type="button" />
        ) : (
          <div className={styles.under}>
            <SiteIcon b={b} size={14} />
            {title}
          </div>
        )}
      </>
    ),
  }[layout]();

  return (
    <li
      className={styles[layout]}
      data-choosing={isChoosing}
      data-chosen={isChosen}
      data-on-page={isOnPage || undefined}
      data-over={isOver}
      data-saving={!!b.pending}
      data-takes={takesFiles}
      draggable={!b.pending && !isTouch}
      id={isOnPage ? `saved-${b._id}` : undefined}
      onClick={e => {
        const target = e.target as Element;
        if (b.pending || target.closest('button:not([data-main])')) return;
        if (on.choose && !isOnPage && (isChoosing || e.ctrlKey || e.metaKey || e.shiftKey)) {
          e.preventDefault();
          on.choose(b, e.shiftKey);
        } else if (target.closest('a')) on.opened(b);
        else on.open(b);
      }}
      onContextMenu={e => {
        if (!b.pending) on.menu(e, b);
      }}
      onDragLeave={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsOver(false);
      }}
      onDragOver={e => {
        // Files dropped on a bookmark are added to it
        if (!takesFiles || !e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.stopPropagation();
        setIsOver(true);
      }}
      onDragStart={e => e.dataTransfer.setData('text/bookmark-id', b._id)}
      onDrop={e => {
        setIsOver(false);
        if (!takesFiles || !e.dataTransfer.files.length) return;
        e.preventDefault();
        e.stopPropagation();
        on.attach(b, Array.from(e.dataTransfer.files));
      }}>
      {body}
      {!isRow && star}
      {check}
      {tools}
    </li>
  );
});

export default Item;
