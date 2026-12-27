'use client';
/* eslint-disable react-memo/require-memo, react-memo/require-usememo -- a short list, drawn again when it changes */
import {ChevronDown, Download, ExternalLink, FileText, Link2, ListCollapse, MoreHorizontal, Pencil, Pin, PinOff, Plus, Trash2, Upload} from 'lucide-react';
import React, {useRef, useState} from 'react';

import {notify} from '../shell/feedback';
import lib from '../shell/library.module.css';
import {MenuEntry, useMenu} from '../shell/Menu';
import Segments from '../shell/Segments';
import {shortDate} from '../shell/time';
import ui from '../shell/ui.module.css';
import {docHref} from './DecisionsCard';
import FormWindow, {useForm} from './FormWindow';
import InlineNote from './InlineNote';
import styles from './page.module.css';
import {expiryOf, notSaved} from './parts';
import PinButton from './PinButton';
import {focusedOn} from './usePart';
import type {ProfileStore} from './useProfile';
import {
  dateInputToIso,
  deleteVendorFile,
  formatBytes,
  hostOf,
  isoToDateInput,
  MAX_UPLOAD_BYTES,
  normalizeUrl,
  UploadedFile,
  uploadVendorFile,
  VENDOR_DOC_TYPES,
  VendorDocType,
  VendorDocument,
  vendorFileUrl,
} from './vendorApi';

const TOO_BIG = 'Files must be 4 MB or smaller. Save larger files as a link instead.';
const NOTES_HINT = 'What this covers, key terms, renewal notice period, who signed it…';
const nameOf = (file: File) => file.name.replace(/\.[^.]+$/, '') || file.name;
const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes('Files');

interface FormProps {
  document?: VendorDocument;
  /** Dropped on the page */
  file?: File;
  onClose: () => void;
  onSave: (fields: Partial<VendorDocument>) => Promise<unknown>;
  types: readonly VendorDocType[];
}

/** A document: an uploaded file or a link to one, with its dates and notes. */
function DocumentWindow({document: doc, file: dropped, onClose, onSave, types}: FormProps) {
  const {changedIn, isChanged, set, values} = useForm({
    docType: doc?.docType || types[0],
    expiryDate: isoToDateInput(doc?.expiryDate),
    file: (dropped || null) as File | null,
    notes: doc?.notes || '',
    signedDate: isoToDateInput(doc?.signedDate),
    source: (doc && !doc.fileId ? 'link' : 'file') as 'file' | 'link',
    title: doc?.title || (dropped ? nameOf(dropped) : ''),
    url: doc?.url || '',
  });
  const [isOver, setIsOver] = useState(false);
  const [wrongFile, setWrongFile] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const {file} = values;
  const take = (next?: File) => {
    if (!next) return;
    setWrongFile(next.size > MAX_UPLOAD_BYTES ? TOO_BIG : '');
    if (next.size > MAX_UPLOAD_BYTES) return;
    // The name follows the file until it is written by hand
    if (!values.title.trim() || (file && values.title === nameOf(file))) set('title', nameOf(next));
    set('file', next);
  };
  const submit = async () => {
    const title = values.title.trim();
    if (!title) throw new Error('Give the document a name.');
    if (values.source === 'file' && !file && !doc?.fileId) throw new Error('Choose a file to upload.');
    const url = normalizeUrl(values.url);
    if (values.source === 'link' && !url) throw new Error('Enter the document’s web address.');
    let uploaded: UploadedFile | null = null;
    try {
      if (values.source === 'file' && file) uploaded = await uploadVendorFile(file, file.name);
      const details = {docType: values.docType, expiryDate: dateInputToIso(values.expiryDate), notes: values.notes.trim(), signedDate: dateInputToIso(values.signedDate), title};
      await onSave({
        ...(uploaded && {contentType: uploaded.contentType, fileId: uploaded._id, fileName: uploaded.filename, size: uploaded.size, url: ''}),
        ...(values.source === 'link' && {contentType: '', fileId: null, fileName: '', size: 0, url: url || ''}),
        ...(doc ? changedIn(details) : details),
      });
    } catch (cause) {
      if (uploaded) void deleteVendorFile(uploaded._id);
      throw cause;
    }
  };
  return (
    <FormWindow
      isChanged={isChanged || !!dropped}
      isEdit={!!doc}
      onClose={onClose}
      onSubmit={submit}
      submitLabel={doc ? 'Save changes' : 'Save document'}
      title={doc ? 'Edit document' : 'Add a document'}
      what="document">
      <Segments
        className={styles.wideChoice}
        label="Where it is"
        onChange={source => set('source', source)}
        options={[
          {id: 'file', label: 'Upload a file'},
          {id: 'link', label: 'Link to a file'},
        ]}
        value={values.source}
      />
      {values.source === 'file' ? (
        <div>
          <button
            className={styles.file}
            data-over={isOver}
            onClick={() => input.current?.click()}
            onDragLeave={() => setIsOver(false)}
            onDragOver={e => {
              if (!hasFiles(e)) return;
              e.preventDefault();
              setIsOver(true);
            }}
            onDrop={e => {
              e.preventDefault();
              setIsOver(false);
              take(e.dataTransfer.files[0]);
            }}
            type="button">
            {file ? <FileText /> : <Upload />}
            <b>{file?.name || doc?.fileName || 'Choose a file or drop it here'}</b>
            <span>{file ? `${formatBytes(file.size)}, click to choose another` : doc?.fileName ? 'Choose a file to replace it' : 'PDF, Word, Excel, or images up to 4 MB'}</span>
          </button>
          <input
            hidden
            onChange={e => {
              take(e.target.files?.[0]);
              e.target.value = '';
            }}
            ref={input}
            type="file"
          />
          {wrongFile && (
            <p className={styles.wrong} role="alert">
              {wrongFile}
            </p>
          )}
        </div>
      ) : (
        <label>
          <span>Web address</span>
          <input autoFocus className={ui.field} inputMode="url" onChange={e => set('url', e.target.value)} placeholder="SharePoint, Drive, or DocuSign link" type="text" value={values.url} />
        </label>
      )}
      <label>
        <span>Name</span>
        <input className={ui.field} maxLength={200} onChange={e => set('title', e.target.value)} placeholder="Master services agreement" type="text" value={values.title} />
      </label>
      <label>
        <span>Type</span>
        <select className={ui.field} onChange={e => set('docType', e.target.value as VendorDocType)} value={values.docType}>
          {/* A type that is no longer among the choices is kept */}
          {[...types, ...(types.includes(values.docType) ? [] : [values.docType])].map(t => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <div className={lib.two}>
        <label>
          <span>Signed</span>
          <input className={ui.field} onChange={e => set('signedDate', e.target.value)} type="date" value={values.signedDate} />
        </label>
        <label>
          <span>Expires</span>
          <input className={ui.field} onChange={e => set('expiryDate', e.target.value)} type="date" value={values.expiryDate} />
        </label>
      </div>
      <label>
        <span>Notes</span>
        <textarea className={ui.field} maxLength={4000} onChange={e => set('notes', e.target.value)} placeholder={NOTES_HINT} rows={3} value={values.notes} />
      </label>
    </FormWindow>
  );
}

const timeOf = (date?: string | null) => (date ? new Date(date).getTime() : Infinity);
/** Pinned first, then what runs out soonest, then the newest. */
const inOrder = (a: VendorDocument, b: VendorDocument) =>
  Number(!!b.pinned) - Number(!!a.pinned) || (timeOf(a.expiryDate) === timeOf(b.expiryDate) ? 0 : timeOf(a.expiryDate) - timeOf(b.expiryDate)) || new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();

interface Props {
  documents: VendorDocument[];
  /** Asked for from somewhere else: its details are open */
  focusId?: string;
  store: ProfileStore;
  /** Vendors have MSA, DPA, SOW…; projects and people have their own kinds */
  types: readonly VendorDocType[];
}

/** Agreements, reports and other files, with how long they are good for. */
export default function DocumentsCard({documents, focusId, store, types}: Props) {
  const [form, setForm] = useState<{document?: VendorDocument; file?: File} | null>(null);
  const [opened, setOpened] = useState<string | null>(() => focusedOn('doc', focusId));
  const [filter, setFilter] = useState<VendorDocType | 'all'>('all');
  const [isOver, setIsOver] = useState(false);
  const {menu, open} = useMenu();
  const inUse = [...new Set(documents.map(d => d.docType))].sort((a, b) => a.localeCompare(b));
  // The last one of the chosen kind may be gone
  const kind = filter !== 'all' && inUse.includes(filter) ? filter : 'all';
  const shown = documents.filter(d => kind === 'all' || d.docType === kind).sort(inOrder);

  const change = (d: VendorDocument, fields: Partial<VendorDocument>) => store.change('documents', d._id as string, fields);
  const pin = (d: VendorDocument) => void change(d, {pinned: !d.pinned}).catch(notSaved);
  const details = (d: VendorDocument) => setOpened(opened === d._id ? null : d._id || null);
  const more = (d: VendorDocument): MenuEntry[] => [
    d.fileId
      ? {Icon: Download, label: 'Download', onSelect: () => window.location.assign(vendorFileUrl(d.fileId as string, true))}
      : {Icon: ExternalLink, label: 'Open in a new tab', onSelect: () => window.open(d.url, '_blank', 'noopener')},
    {Icon: ListCollapse, label: opened === d._id ? 'Hide notes and dates' : 'Notes and dates', onSelect: () => details(d)},
    {Icon: d.pinned ? PinOff : Pin, label: d.pinned ? 'Unpin' : 'Pin to the overview', onSelect: () => pin(d)},
    {Icon: Pencil, label: 'Edit', onSelect: () => setForm({document: d})},
    {kind: 'separator'},
    {danger: true, Icon: Trash2, label: 'Delete', onSelect: () => store.takeOut('documents', d, 'Document deleted')},
  ];

  return (
    <>
      <section
        aria-label="Agreements and documents"
        className={styles.part}
        onDragLeave={e => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsOver(false);
        }}
        onDragOver={e => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          setIsOver(true);
        }}
        onDrop={e => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          setIsOver(false);
          const file = e.dataTransfer.files[0];
          if (file && file.size > MAX_UPLOAD_BYTES) notify(TOO_BIG, {tone: 'error'});
          else if (file) setForm({file});
        }}>
        <div className={styles.bar}>
          <h2>
            Agreements and documents
            {documents.length > 0 && <small>{documents.length}</small>}
          </h2>
          <span className={styles.gap} />
          {inUse.length > 1 && (
            <select aria-label="Filter by document type" className={`${ui.field} ${styles.filter}`} onChange={e => setFilter(e.target.value as VendorDocType | 'all')} value={kind}>
              <option value="all">All types</option>
              {inUse.map(t => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}
          <button className={`${ui.btn} ${ui.primary}`} onClick={() => setForm({})} type="button">
            <Plus /> Add document
          </button>
        </div>
        {!documents.length ? (
          <p className={styles.empty}>
            {types === VENDOR_DOC_TYPES ? 'Keep MSAs, DPAs, SOWs, and NDAs here with their signed and expiry dates.' : 'Keep agreements, reports and other files here, with their dates.'} You’ll see a warning 60 days before one expires. A file can also be dropped here.
          </p>
        ) : (
          <ul className={styles.items}>
            {shown.map(d => {
              const expiry = expiryOf(d.expiryDate);
              const isOut = !!d._id && opened === d._id;
              const place = d.fileId ? formatBytes(d.size) : hostOf(d.url || '');
              return (
                <li className={styles.item} id={`doc-${d._id}`} key={d._id || d.title} onContextMenu={e => d._id && open(e, more(d), `More for ${d.title}`)}>
                  <div className={styles.line}>
                    {d.fileId ? <FileText /> : <Link2 />}
                    <a className={styles.title} href={docHref(d)} rel="noopener noreferrer" target="_blank">
                      <strong>{d.title}</strong>
                      <small>{[d.docType, place, !isOut && d.notes].filter(Boolean).join(' · ')}</small>
                    </a>
                    {d.pinned && <Pin aria-label="Pinned" className={`${styles.pin} ${styles.narrow}`} role="img" />}
                    {expiry && (
                      <span className={styles.when} data-look={expiry.look} data-tip={`Until ${shortDate(d.expiryDate)}`}>
                        {expiry.text}
                      </span>
                    )}
                    {d._id && (
                      <div className={styles.tools}>
                        <button aria-expanded={isOut} aria-label={`Details of ${d.title}`} className={`${ui.iconBtn} ${styles.wide}`} data-tip="Notes and dates" onClick={() => details(d)} type="button">
                          <ChevronDown data-turn />
                        </button>
                        <PinButton className={styles.wide} label={d.title} onToggle={() => pin(d)} pinned={!!d.pinned} />
                        <button aria-haspopup="menu" aria-label={`More for ${d.title}`} className={ui.iconBtn} onClick={e => open(e, more(d), `More for ${d.title}`, 'end')} type="button">
                          <MoreHorizontal />
                        </button>
                      </div>
                    )}
                  </div>
                  {isOut && (
                    <div className={styles.under}>
                      <InlineNote addLabel="Add notes" clampLines={8} editLabel="Edit notes" id={`document ${d._id}`} label={`Notes on ${d.title}`} maxLength={4000} onSave={notes => change(d, {notes})} placeholder={NOTES_HINT} value={d.notes || ''} />
                      <small>
                        {[d.signedDate && `Signed ${shortDate(d.signedDate)}`, d.expiryDate && `${expiry && expiry.look === 'bad' ? 'expired' : 'expires'} ${shortDate(d.expiryDate)}`, d.fileName, d.createdAt && `added ${shortDate(d.createdAt)}`]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {isOver && <div className={lib.drop}>Drop to add it here</div>}
        {menu}
      </section>
      {/* Beside the list: a file dropped on this window is not one for the list */}
      {form && (
        <DocumentWindow
          {...form}
          onClose={() => setForm(null)}
          onSave={fields => (form.document ? change(form.document, fields) : store.add('documents', {createdAt: new Date().toISOString(), docType: types[0], title: '', ...fields}))}
          types={types}
        />
      )}
    </>
  );
}
