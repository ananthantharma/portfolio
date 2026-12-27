'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a short list, drawn again when it changes */
import {Copy, Globe, MoreHorizontal, Pencil, Pin, PinOff, Plus, Trash2} from 'lucide-react';
import React, {useState} from 'react';

import {copyToClipboard} from '../../Tasks/TaskExtras';
import {notify} from '../shell/feedback';
import {MenuEntry, useMenu} from '../shell/Menu';
import ui from '../shell/ui.module.css';
import FormWindow, {useForm} from './FormWindow';
import styles from './page.module.css';
import {notSaved} from './parts';
import PinButton from './PinButton';
import type {ProfileStore} from './useProfile';
import {hostOf, normalizeUrl, VendorLink} from './vendorApi';

function LinkWindow({link, onClose, onSave}: {link?: VendorLink; onClose: () => void; onSave: (fields: Pick<VendorLink, 'title' | 'url'>) => Promise<unknown>}) {
  const {isChanged, set, values} = useForm({title: link?.title || '', url: link?.url || ''});
  const submit = async () => {
    const url = normalizeUrl(values.url);
    if (!url) throw new Error('Enter a web address, like support.vendor.com');
    await onSave({title: values.title.trim() || hostOf(url), url});
  };
  return (
    <FormWindow isChanged={isChanged} isEdit={!!link} onClose={onClose} onSubmit={submit} submitLabel={link ? 'Save changes' : 'Save link'} title={link ? 'Edit link' : 'Add a link'} what="link" width="440px">
      <label>
        <span>Web address</span>
        <input autoFocus className={ui.field} inputMode="url" onChange={e => set('url', e.target.value)} placeholder="support.vendor.com" type="text" value={values.url} />
      </label>
      <label>
        <span>Name</span>
        <input className={ui.field} maxLength={200} onChange={e => set('title', e.target.value)} placeholder="Support portal" type="text" value={values.title} />
      </label>
    </FormWindow>
  );
}

/** Portals, status pages, shared folders: whatever is opened often. */
export default function LinksCard({links, store}: {links: VendorLink[]; store: ProfileStore}) {
  const [form, setForm] = useState<{link?: VendorLink} | null>(null);
  const {menu, open} = useMenu();
  const shown = [...links].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  const change = (l: VendorLink, fields: Partial<VendorLink>) => store.change('links', l._id as string, fields);
  const pin = (l: VendorLink) => void change(l, {pinned: !l.pinned}).catch(notSaved);
  const more = (l: VendorLink): MenuEntry[] => [
    {Icon: Copy, label: 'Copy address', onSelect: () => void copyToClipboard(l.url).then(() => notify('Address copied'))},
    {Icon: l.pinned ? PinOff : Pin, label: l.pinned ? 'Unpin' : 'Pin to the overview', onSelect: () => pin(l)},
    {Icon: Pencil, label: 'Edit', onSelect: () => setForm({link: l})},
    {kind: 'separator'},
    {danger: true, Icon: Trash2, label: 'Remove', onSelect: () => store.takeOut('links', l, 'Link removed')},
  ];
  return (
    <section aria-label="Links" className={styles.part}>
      <div className={styles.bar}>
        <h2>
          Links
          {links.length > 0 && <small>{links.length}</small>}
        </h2>
        <span className={styles.gap} />
        <button className={`${ui.btn} ${ui.outline}`} onClick={() => setForm({})} type="button">
          <Plus /> Add link
        </button>
      </div>
      {!links.length ? (
        <p className={styles.empty}>Save portals, status pages, shared folders, and anything else you open often.</p>
      ) : (
        <ul className={styles.items}>
          {shown.map(l => (
            <li className={styles.item} id={`link-${l._id}`} key={l._id || l.url} onContextMenu={e => l._id && open(e, more(l), `More for ${l.title}`)}>
              <div className={styles.line}>
                <Globe />
                <a className={styles.title} href={l.url} rel="noopener noreferrer" target="_blank">
                  <strong>{l.title}</strong>
                  <small>{hostOf(l.url)}</small>
                </a>
                {l.pinned && <Pin aria-label="Pinned" className={`${styles.pin} ${styles.narrow}`} role="img" />}
                {l._id && (
                  <div className={styles.tools}>
                    <PinButton className={styles.wide} label={l.title} onToggle={() => pin(l)} pinned={!!l.pinned} />
                    <button aria-haspopup="menu" aria-label={`More for ${l.title}`} className={ui.iconBtn} onClick={e => open(e, more(l), `More for ${l.title}`, 'end')} type="button">
                      <MoreHorizontal />
                    </button>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {menu}
      {form && <LinkWindow {...form} onClose={() => setForm(null)} onSave={fields => (form.link ? change(form.link, fields) : store.add('links', fields))} />}
    </section>
  );
}
