/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';
import {Check, ExternalLink, FileImage, Loader2, Trash2} from 'lucide-react';
import {useEffect, useState} from 'react';

import {api, ghostBtn, primaryBtn, Sheet} from '@/components/Stocks/ui';

import InvoiceFields from './InvoiceFields';
import {previewOf} from './pictures';
import {Invoice, InvoiceForm, toForm} from './types';

/**
 * One invoice: its picture (fetched only now) beside its fields, which can be changed or deleted.
 * An older invoice without a list preview gets one made from its picture the first time it's opened.
 */
export default function InvoiceDetail({invoice, onClose, onChanged, onDeleted}: {
  invoice: Invoice | null;
  onClose: () => void;
  onChanged: (inv: Invoice) => void;
  onDeleted: (id: string) => void;
}) {
  const [form, setForm] = useState<InvoiceForm>(toForm());
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pictureFailed, setPictureFailed] = useState(false);

  useEffect(() => {
    if (!invoice) return;
    setForm(toForm(invoice));
    setError(null);
    setBusy(null);
    setPictureFailed(false);
  }, [invoice]);

  if (!invoice) return null;
  const picture = `/api/invoices/${invoice._id}/picture`;

  const backfillPreview = async (img: HTMLImageElement) => {
    if (invoice.hasThumb) return;
    try {
      const thumb = await previewOf(img.currentSrc || img.src);
      const res = await api<{data: Invoice}>(`/api/invoices/${invoice._id}`, {method: 'PATCH', json: {thumb}});
      onChanged(res.data);
    } catch {
      // a preview is a nicety; the list shows an icon without one
    }
  };

  const save = async () => {
    setBusy('save');
    setError(null);
    try {
      const res = await api<{data: Invoice}>(`/api/invoices/${invoice._id}`, {method: 'PUT', json: form});
      onChanged(res.data);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!confirm(`Delete the invoice from ${invoice.vendorName || 'this vendor'}?${invoice.drive ? ' Its picture stays in your Google Drive.' : ''}`)) return;
    setBusy('delete');
    try {
      await api(`/api/invoices/${invoice._id}`, {method: 'DELETE'});
      onDeleted(invoice._id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete');
      setBusy(null);
    }
  };

  return (
    <Sheet open onClose={onClose} title={invoice.vendorName || 'Invoice'} wide>
      <div className="grid gap-5 sm:grid-cols-[minmax(0,17rem)_1fr]">
        <div className="space-y-2">
          {invoice.hasPicture && !pictureFailed ? (
            <a href={picture} target="_blank" rel="noreferrer" className="block">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={picture}
                alt={`Invoice from ${invoice.vendorName || 'vendor'}`}
                className="max-h-72 w-full rounded-2xl border border-slate-200 bg-slate-50 object-contain sm:max-h-[28rem]"
                onLoad={e => backfillPreview(e.currentTarget)}
                onError={() => setPictureFailed(true)}
              />
            </a>
          ) : (
            <div className="flex h-40 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-200 text-[13px] text-slate-400">
              <FileImage size={22} />
              {pictureFailed ? 'The picture could not be opened here.' : 'No picture'}
            </div>
          )}
          {invoice.drive?.webViewLink && (
            <a href={invoice.drive.webViewLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-indigo-600 hover:text-indigo-500">
              <ExternalLink size={13} /> Open in Google Drive
            </a>
          )}
        </div>
        <div>
          <InvoiceFields value={form} onChange={setForm} disabled={!!busy} />
          {error && <p className="mt-3 text-[13px] text-[#b4233b]">{error}</p>}
          <div className="mt-5 flex items-center gap-2">
            <button type="button" className={`${ghostBtn} text-[#b4233b]`} onClick={remove} disabled={!!busy} aria-label="Delete invoice">
              {busy === 'delete' ? <Loader2 className="animate-spin" size={16} /> : <Trash2 size={16} />}
            </button>
            <div className="ml-auto flex gap-2">
              <button type="button" className={ghostBtn} onClick={onClose} disabled={!!busy}>
                Cancel
              </button>
              <button type="button" className={primaryBtn} onClick={save} disabled={!!busy}>
                {busy === 'save' ? <Loader2 className="animate-spin" size={16} /> : <Check size={16} />} Save
              </button>
            </div>
          </div>
        </div>
      </div>
    </Sheet>
  );
}
