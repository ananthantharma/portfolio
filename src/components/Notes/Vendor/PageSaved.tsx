'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- one tab at a time; the items are memoized */
import {ClipboardPaste, FileText, Image as ImageIcon, Link2, Unlink, Upload} from 'lucide-react';
import React, {useMemo, useRef, useState} from 'react';

import {addedAt, type Bm, type BmType, hrefOf, pageCollection, readTransfer, typeOf} from '@/lib/bookmarksClient';

import {useVendorOptions, type VendorOption} from '../../Tasks/TaskExtras';
import list from '../Bookmarks/Bookmarks.module.css';
import Editor, {draftOf, type EditorHandle} from '../Bookmarks/Editor';
import Item, {type ItemActions, type Layout} from '../Bookmarks/Item';
import {bringClipboard, copyText, itemActions} from '../Bookmarks/itemActions';
import {Lightbox} from '../Bookmarks/parts';
import {type Bookmarks, type Brought} from '../Bookmarks/useBookmarks';
import lib from '../shell/library.module.css';
import {useMenu} from '../shell/Menu';
import Segments from '../shell/Segments';
import ui from '../shell/ui.module.css';
import {useStable} from '../shell/useStable';
import Window, {type Pasted, useBeforeClose, usePasteAnywhere} from '../shell/Window';
import {useMedia} from '../useMedia';
import styles from './page.module.css';
import {Bones, Failed} from './parts';
import {usePagePaste} from './usePagePaste';

const KINDS: {Icon: typeof Link2; id: BmType; label: string; layout: Layout}[] = [
  {Icon: ImageIcon, id: 'image', label: 'Pictures', layout: 'moodboard'},
  {Icon: Link2, id: 'link', label: 'Links', layout: 'list'},
  {Icon: FileText, id: 'file', label: 'Files', layout: 'list'},
];
/** What is being saved, then the favourites, then the newest. */
const inOrder = (a: Bm, b: Bm) => Number(!!b.pending) - Number(!!a.pending) || Number(!!b.favorite) - Number(!!a.favorite) || addedAt(b) - addedAt(a);

interface EditProps {
  actions: Bookmarks;
  item: Bm;
  onClose: () => void;
  onDelete: (b: Bm) => void;
  onShow: (b: Bm) => void;
  pages: VendorOption[] | null;
}
function Form({actions, item, onClose, ...more}: EditProps) {
  const editor = useRef<EditorHandle>(null);
  const [start] = useState(() => draftOf(item));
  useBeforeClose(async () => !!(await editor.current?.leave()));
  const take = (data: DataTransfer | null) => {
    const {files, images} = readTransfer(data);
    if (images.length + files.length) editor.current?.addFiles([...images, ...files]);
    return images.length + files.length > 0;
  };
  usePasteAnywhere((e: Pasted) => {
    if (take(e.clipboardData)) e.preventDefault();
  });
  const tags = useMemo(() => [...new Set((actions.items || []).flatMap(b => b.tags || []))], [actions.items]);
  return (
    <div
      className={list.alone}
      onDragOver={e => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDrop={e => {
        if (take(e.dataTransfer)) e.preventDefault();
      }}>
      <Editor actions={actions} collections={[]} item={item} onClose={onClose} ref={editor} start={start} tags={tags} {...more} />
    </div>
  );
}

interface Props {
  actions: Bookmarks;
  kind: 'person' | 'project' | 'vendor';
  name: string;
  sectionId: string;
}

/** Links, pictures and files kept with this page. Paste or drop them anywhere on it. They are in Bookmarks too. */
export default function PageSaved({actions, kind, name, sectionId}: Props) {
  const {error, items, load} = actions;
  const [only, setOnly] = useState<BmType | 'any'>('any');
  const [editing, setEditing] = useState<Bm | null>(null);
  const [shownId, setShownId] = useState<string | null>(null);
  const [isOver, setIsOver] = useState(false);
  const pages = useVendorOptions();
  const isTouch = useMedia('(pointer: coarse)');
  const {menu, open: openMenu} = useMenu();
  const picker = useRef<HTMLInputElement>(null);
  const pickFor = useRef<Bm | null>(null);

  const groups = useMemo(() => {
    const all = [...(items || [])].sort(inOrder);
    return KINDS.map(k => ({...k, items: all.filter(b => typeOf(b) === k.id)})).filter(k => k.items.length);
  }, [items]);
  // The last one of the chosen kind may just have gone
  const shown = groups.some(g => g.id === only) ? groups.filter(g => g.id === only) : groups;
  const real = (items || []).filter(b => !b.pending);
  const pictures = groups.find(g => g.id === 'image')?.items.filter(b => !b.pending) || [];
  // The window stays while its item is saved to another page
  const item = editing && (real.find(b => b._id === editing._id) || editing);

  const bring = (got: Brought) => {
    if (!got.urls.length && !got.images.length && !got.files.length) return false;
    void actions.bring(got, {category: pageCollection(kind), sectionId});
    return true;
  };
  usePagePaste(e => {
    if (bring(readTransfer(e.clipboardData))) e.preventDefault();
  });
  const pick = (b: Bm | null) => {
    pickFor.current = b;
    picker.current?.click();
  };
  const edit = (b: Bm) => {
    setShownId(null);
    setEditing(b);
  };
  const remove = (b: Bm) => {
    setEditing(null);
    actions.remove([b._id]);
  };
  const can = itemActions(actions, {attach: pick, edit, remove, show: b => setShownId(b._id)});
  const on = useStable<ItemActions>({
    attach: (b, files) => void actions.attach(b, files),
    copy: b => void copyText(hrefOf(b.url), 'Link copied'),
    edit,
    menu: (e, b) =>
      openMenu(
        e,
        can.menuOf(b, [{Icon: Unlink, label: 'Take off this page', onSelect: () => void actions.changeMany([b._id], {sectionId: null}, 'Taken off this page. It is still in Bookmarks.')}]),
        `More for ${b.title}`,
        e.type === 'contextmenu' ? 'start' : 'end',
      ),
    open: can.open,
    opened: actions.markOpened,
    star: can.star,
  });
  const isOurs = (e: React.DragEvent) => !e.dataTransfer.types.includes('text/bookmark-id') && ['Files', 'text/uri-list'].some(type => e.dataTransfer.types.includes(type));

  return (
    <>
      <section
        aria-label="Saved"
        className={`${styles.part} ${styles.saved}`}
        onDragLeave={e => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsOver(false);
        }}
        onDragOver={e => {
          if (isOurs(e)) e.preventDefault();
        }}
        // Files held over a link are added to it, not to the page
        onDragOverCapture={e => setIsOver(isOurs(e) && !(e.dataTransfer.types.includes('Files') && (e.target as Element).closest('[data-takes="true"]')))}
        onDrop={e => {
          if (!e.dataTransfer.types.includes('text/bookmark-id') && bring(readTransfer(e.dataTransfer))) e.preventDefault();
        }}
        onDropCapture={() => setIsOver(false)}>
        <div className={styles.bar}>
          <h2>
            Saved
            {real.length > 0 && <small>{real.length}</small>}
          </h2>
          {groups.length > 1 && <Segments className={styles.slide} label="Show" onChange={setOnly} options={[{id: 'any', label: 'All'}, ...groups.map(g => ({count: g.items.length, id: g.id, label: g.label}))]} value={shown.length > 1 ? 'any' : shown[0].id} />}
          <span className={styles.gap} />
          <button className={`${ui.btn} ${ui.outline}`} onClick={() => pick(null)} type="button">
            <Upload /> Upload
          </button>
          <button className={`${ui.btn} ${ui.primary}`} data-tip="The link or picture you copied" data-tip-keys="Ctrl V" onClick={() => void bringClipboard(bring)} type="button">
            <ClipboardPaste /> Paste
          </button>
        </div>
        {!items ? (
          error ? (
            <Failed onRetry={load}>What is saved here couldn’t be loaded. {error}</Failed>
          ) : (
            <Bones label="Loading what is saved here" />
          )
        ) : !items.length ? (
          <div className={styles.blank}>
            <ClipboardPaste />
            <b>Paste links and screenshots for {name}</b>
            <p>Copy a link or a picture anywhere, come back here and press Ctrl+V. Files can be dropped on the page. Pictures and files are kept in your Google Drive, and everything here is in Bookmarks too.</p>
          </div>
        ) : (
          shown.map(group => (
            <React.Fragment key={group.id}>
              {shown.length > 1 && (
                <h3 className={styles.group}>
                  <group.Icon />
                  {group.label} <small>{group.items.length}</small>
                </h3>
              )}
              <ul className={list.items} data-layout={group.layout}>
                {group.items.map(b => (
                  <Item b={b} isOnPage isTouch={isTouch} key={b._id} layout={group.layout} on={on} progress={actions.uploads[b._id]?.progress} />
                ))}
              </ul>
            </React.Fragment>
          ))
        )}
        {isOver && <div className={lib.drop}>Drop to save to {name}</div>}
        <input
          hidden
          multiple
          onChange={e => {
            const files = Array.from(e.target.files || []);
            e.target.value = '';
            if (pickFor.current) void actions.attach(pickFor.current, files);
            else bring({files: files.filter(f => !f.type.startsWith('image/')), images: files.filter(f => f.type.startsWith('image/')), urls: []});
          }}
          ref={picker}
          type="file"
        />
      </section>
      {menu}
      {item && (
        <Window key={item._id} label={item.kind === 'image' ? 'Edit picture' : 'Edit bookmark'} onClose={() => setEditing(null)} width="440px">
          <Form actions={actions} item={item} onClose={() => setEditing(null)} onDelete={remove} onShow={b => setShownId(b._id)} pages={pages} />
        </Window>
      )}
      {shownId && <Lightbox id={shownId} list={pictures} onClose={() => setShownId(null)} onEdit={edit} onId={setShownId} />}
    </>
  );
}
