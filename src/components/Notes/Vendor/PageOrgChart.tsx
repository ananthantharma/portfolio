'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo, @next/next/no-img-element -- one picture, from the site itself */
import {ClipboardPaste, ImageOff, Mail, Maximize2, MoreHorizontal, Network, PenLine, Phone, Trash2, Upload} from 'lucide-react';
import React, {useMemo, useRef, useState} from 'react';

import {readClipboard} from '@/lib/bookmarksClient';
import {readPaste} from '@/lib/pasted';

import type {ProcessFlowEmbed} from '../../ProcessFlow/ProcessFlowBuilder';
import {Face} from '../Contacts/parts';
import {askFirst, notify} from '../shell/feedback';
import lazyPart from '../shell/lazyPart';
import lib from '../shell/library.module.css';
import {Anchor, MenuEntry, Popover, useMenu} from '../shell/Menu';
import PictureViewer from '../shell/PictureViewer';
import Segments from '../shell/Segments';
import {NoteBones} from '../shell/Skeleton';
import {shortDate} from '../shell/time';
import ui from '../shell/ui.module.css';
import Window from '../shell/Window';
import styles from './page.module.css';
import {ListBar, notSaved} from './parts';
import {usePagePaste} from './usePagePaste';
import type {ProfileStore} from './useProfile';
import {deleteVendorFile, FlowData, FlowNode, shrinkImage, uploadVendorFile, VendorContact, vendorFileUrl, VendorKeyContact, VendorProfile} from './vendorApi';

const ProcessFlowBuilder = lazyPart<{embed?: ProcessFlowEmbed}>(() => import('../../ProcessFlow/ProcessFlowBuilder'), NoteBones);

// Must match the padding ProcessFlowBuilder uses when it renders the PNG preview
const PNG_PAD = 40;

/** The contact a box in the chart is about: the box has their name in it. */
function contactIn(node: FlowNode, people: VendorKeyContact[]) {
  const title = node.title.toLowerCase();
  return people.find(kc => {
    const name = kc.contactId.name.trim().toLowerCase();
    return name.length > 1 && title.includes(name);
  });
}

/** The key contacts under the vendor, to start from. */
function firstChart(vendor: string, people: VendorKeyContact[]): FlowData {
  const blank = {badge: '', border: '', font: ''};
  return {
    canvasBg: '#ffffff',
    dir: 'TB',
    edges: people.map((_, i) => ({from: 'n1', fromSide: null, id: `e${i + 1}`, label: '', to: `n${i + 2}`, toSide: null})),
    nodes: [
      {h: 56, id: 'n1', shape: 'pill', sub: '', theme: 'start', title: vendor, w: 230, x: 80, y: 40, ...blank},
      ...people.map((kc, i) => ({h: 74, id: `n${i + 2}`, shape: 'rect', sub: kc.role || kc.contactId.position || '', theme: 'blue', title: kc.contactId.name, w: 210, x: 80 + i * 240, y: 180, ...blank})),
    ],
    wrap: 4,
  };
}

/** Where the boxes of key contacts are in the drawn picture, in percent. */
function spotsOf(chart: FlowData | null | undefined, people: VendorKeyContact[]) {
  const nodes = chart?.nodes || [];
  if (!nodes.length) return [];
  const left = Math.min(...nodes.map(n => n.x)) - PNG_PAD;
  const top = Math.min(...nodes.map(n => n.y)) - PNG_PAD;
  const width = Math.max(...nodes.map(n => n.x + n.w)) + PNG_PAD - left;
  const height = Math.max(...nodes.map(n => n.y + n.h)) + PNG_PAD - top;
  const part = (value: number, of: number) => `${(value / of) * 100}%`;
  return nodes.flatMap(node => {
    const match = contactIn(node, people);
    if (!match) return [];
    const {contactId: contact, role} = match;
    return [{contact, id: node.id, role: role || contact.position || node.sub, style: {height: part(node.h, height), left: part(node.x - left, width), top: part(node.y - top, height), width: part(node.w, width)}}];
  });
}

/** The vendor's org chart: a picture that was pasted or uploaded, or one drawn here. */
export default function PageOrgChart({name, profile, store}: {name: string; profile: VendorProfile; store: ProfileStore}) {
  const {keyContacts, orgChart} = profile;
  const hasPicture = !!orgChart.imageFileId;
  const hasChart = !!(orgChart.flowData?.nodes?.length && orgChart.flowPngFileId);
  const view = hasPicture && hasChart ? orgChart.view : hasChart ? 'chart' : 'image';
  const fileId = view === 'chart' ? orgChart.flowPngFileId : orgChart.imageFileId;
  const src = fileId ? vendorFileUrl(fileId) : null;

  const input = useRef<HTMLInputElement>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isOver, setIsOver] = useState(false);
  const [isLarge, setIsLarge] = useState(false);
  const [isBuilding, setIsBuilding] = useState(false);
  const [width, setWidth] = useState<number | null>(null);
  const [person, setPerson] = useState<{anchor: Anchor; contact: VendorContact; role: string} | null>(null);
  const {menu, open} = useMenu();
  const spots = useMemo(() => (view === 'chart' ? spotsOf(orgChart.flowData, keyContacts) : []), [keyContacts, orgChart.flowData, view]);

  const run = async (work: () => Promise<unknown>) => {
    setIsBusy(true);
    try {
      await work();
    } catch (cause) {
      notSaved(cause);
    } finally {
      setIsBusy(false);
    }
  };
  /** The one there is now goes for good, so that is asked about. */
  const take = async (file: File) => {
    if (hasPicture && !(await askFirst({body: 'The picture there is now is deleted.', confirmLabel: 'Replace it', title: 'Replace the org chart picture?'}))) return;
    await run(async () => {
      const small = await shrinkImage(file);
      const called = file.name && !/^(image|pasted)/i.test(file.name) ? file.name : `${name} org chart.png`;
      const {_id} = await uploadVendorFile(small, small === file ? called : `${called.replace(/\.\w+$/, '')}.jpg`);
      await store.patch({orgChart: {imageFileId: _id, view: 'image'}}).catch(cause => {
        void deleteVendorFile(_id);
        throw cause;
      });
    });
  };
  usePagePaste(e => {
    const picture = readPaste(e.clipboardData).files.find(f => f.type.startsWith('image/'));
    if (!picture) return;
    e.preventDefault();
    void take(picture);
  });
  const paste = async () => {
    try {
      const {images} = await readClipboard();
      if (images[0]) await take(images[0]);
      else notify('No picture on the clipboard. Copy one, then paste it here.');
    } catch {
      notify('The browser didn’t allow reading the clipboard. Press Ctrl+V instead.');
    }
  };
  const saveChart = async (data: unknown, png: Blob | null) => {
    if (!png) throw new Error('Add at least one box first.');
    const {_id} = await uploadVendorFile(png, `${name} org chart.png`);
    await store.patch({orgChart: {flowData: data as FlowData, flowPngFileId: _id, view: 'chart'}}).catch(cause => {
      void deleteVendorFile(_id);
      throw cause;
    });
  };
  const remove = async (what: 'chart' | 'picture') => {
    const isSure = await askFirst({body: 'This can’t be undone.', confirmLabel: 'Remove', danger: true, title: what === 'picture' ? 'Remove the org chart picture?' : 'Remove the chart you built?'});
    if (isSure) await run(() => store.patch({orgChart: what === 'picture' ? {imageFileId: null, view: 'chart'} : {flowData: null, flowPngFileId: null, view: 'image'}}));
  };
  const more: MenuEntry[] = [
    {Icon: Maximize2, label: 'Show at full size', onSelect: () => setIsLarge(true)},
    {kind: 'separator'},
    {Icon: ClipboardPaste, label: hasPicture ? 'Replace with a copied picture' : 'Paste a picture', onSelect: () => void paste()},
    {Icon: Upload, label: hasPicture ? 'Replace with a file' : 'Upload a picture', onSelect: () => input.current?.click()},
    {kind: 'separator'},
    hasPicture && {danger: true, Icon: ImageOff, label: 'Remove the picture', onSelect: () => void remove('picture')},
    hasChart && {danger: true, Icon: Trash2, label: 'Remove the chart', onSelect: () => void remove('chart')},
  ];

  return (
    <>
      <section
        aria-busy={isBusy}
        aria-label="Org chart"
        className={styles.part}
        onDragLeave={e => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsOver(false);
        }}
        onDragOver={e => {
          if (!e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          setIsOver(true);
        }}
        onDrop={e => {
          setIsOver(false);
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          const picture = Array.from(e.dataTransfer.files).find(f => f.type.startsWith('image/'));
          if (picture) void take(picture);
          else notify('Drop a picture: PNG, JPG, GIF or WebP.', {tone: 'error'});
        }}>
        <ListBar title="Org chart">
          {isBusy ? (
            <span className={styles.when}>Saving…</span>
          ) : (
            src && orgChart.updatedAt && <span className={styles.when}>Updated {shortDate(orgChart.updatedAt)}</span>
          )}
          {hasPicture && hasChart && (
            <Segments
              label="Which org chart"
              onChange={next => void store.patch({orgChart: {view: next}}).catch(notSaved)}
              options={[
                {id: 'chart', label: 'Chart'},
                {id: 'image', label: 'Picture'},
              ]}
              value={view}
            />
          )}
          {src && (
            <>
              <button className={`${ui.btn} ${ui.outline}`} disabled={isBusy} onClick={() => setIsBuilding(true)} type="button">
                <PenLine /> {hasChart ? 'Edit chart' : 'Build chart'}
              </button>
              <button aria-haspopup="menu" aria-label="More for the org chart" className={ui.iconBtn} onClick={e => open(e, more, 'More for the org chart', 'end')} type="button">
                <MoreHorizontal />
              </button>
            </>
          )}
        </ListBar>
        <input
          accept="image/png,image/jpeg,image/gif,image/webp"
          hidden
          onChange={e => {
            const file = e.target.files?.[0];
            if (file) void take(file);
            e.target.value = '';
          }}
          ref={input}
          type="file"
        />
        {!src ? (
          <div className={styles.start}>
            <p>Drop or paste a picture of it, or {keyContacts.length ? 'build one that starts with your key contacts' : 'build one here'}.</p>
            <button className={`${ui.btn} ${ui.outline}`} disabled={isBusy} onClick={() => void paste()} type="button">
              <ClipboardPaste /> Paste image
            </button>
            <button className={`${ui.btn} ${ui.outline}`} disabled={isBusy} onClick={() => input.current?.click()} type="button">
              <Upload /> Upload image
            </button>
            <button className={`${ui.btn} ${ui.outline}`} disabled={isBusy} onClick={() => setIsBuilding(true)} type="button">
              <Network /> Build chart
            </button>
          </div>
        ) : (
          <div className={styles.chart}>
            {/* The builder draws at twice the size, to be sharp: shown as large as it was drawn */}
            <div style={view === 'chart' && width ? {width} : undefined}>
              <button aria-label="Show the org chart at full size" className={styles.picture} data-kind={view} onClick={() => setIsLarge(true)} type="button">
                <img alt={`Org chart of ${name}`} onLoad={e => setWidth(e.currentTarget.naturalWidth / 2)} src={src} />
              </button>
              {spots.map(({contact, id, role, style}) => (
                <button
                  aria-expanded={person?.contact._id === contact._id}
                  aria-haspopup="dialog"
                  aria-label={`How to reach ${contact.name}`}
                  className={styles.spot}
                  key={id}
                  onClick={e => setPerson(person?.contact._id === contact._id ? null : {anchor: e.currentTarget, contact, role})}
                  style={style}
                  type="button"
                />
              ))}
            </div>
          </div>
        )}
        {menu}
        {isOver && <div className={lib.drop}>Drop the picture of the org chart</div>}
      </section>
      {person && (
        <Popover anchor={person.anchor} label={person.contact.name} onClose={() => setPerson(null)} width={260}>
          <div className={styles.card}>
            <Face contact={{name: person.contact.name}} size={32} />
            <p>
              <strong>{person.contact.name}</strong>
              <small>{[person.role, person.contact.department].filter(Boolean).join(' · ')}</small>
            </p>
            {person.contact.email && (
              <a href={`mailto:${person.contact.email}`}>
                <Mail /> <span>{person.contact.email}</span>
              </a>
            )}
            {person.contact.phone && (
              <a href={`tel:${person.contact.phone.replace(/[^\d+#*,]/g, '')}`}>
                <Phone /> <span>{person.contact.phone}</span>
              </a>
            )}
          </div>
        </Popover>
      )}
      {isLarge && src && <PictureViewer at={0} onAt={() => undefined} onClose={() => setIsLarge(false)} pictures={[{name: `Org chart of ${name}`, src}]} />}
      {isBuilding && (
        <Window height="min(820px, 88vh)" isBusy label={`Org chart of ${name}`} maxKey="VENDOR_BUILDER_MAXIMIZED" onClose={() => setIsBuilding(false)} width="1240px">
          {({isMax, toggleMax}) => (
            <ProcessFlowBuilder
              embed={{
                autoArrange: !orgChart.flowData,
                initialData: orgChart.flowData || firstChart(name, keyContacts),
                onClose: () => setIsBuilding(false),
                onSave: saveChart,
                onToggleMaximize: toggleMax,
                startMaximized: isMax,
                startWithOutline: !orgChart.flowData,
                tag: 'ORG CHART',
                title: `${name} · org chart`,
                windowed: true,
              }}
            />
          )}
        </Window>
      )}
    </>
  );
}
