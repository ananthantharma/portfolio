/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';
import {Camera, Check, CloudUpload, ImagePlus, Loader2, PenLine, RotateCcw, Sparkles, TriangleAlert} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';

import {api, ghostBtn, primaryBtn, Sheet} from '@/components/Stocks/ui';
import {DriveFileMeta, uploadToDrive} from '@/lib/driveTransfer';

import InvoiceFields from './InvoiceFields';
import {driveName, INVOICE_FOLDER, previewOf, shrink} from './pictures';
import {Invoice, InvoiceForm, toForm} from './types';

type Drive = {state: 'idle'} | {state: 'sending'; fraction: number} | {state: 'done'; file: DriveFileMeta} | {state: 'failed'; error: string};

/**
 * Add an invoice: take a photo or choose a picture. Gemini reads it while the original goes to Google Drive,
 * so both are usually done by the time the fields are checked. Typing one in by hand works too.
 */
export default function AddInvoice({open, onClose, onSaved}: {open: boolean; onClose: () => void; onSaved: (inv: Invoice) => void}) {
  const cameraInput = useRef<HTMLInputElement>(null);
  const pickInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [form, setForm] = useState<InvoiceForm | null>(null);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [drive, setDrive] = useState<Drive>({state: 'idle'});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const thumb = useRef<Promise<string | null>>(Promise.resolve(null));
  const driveJob = useRef<Promise<DriveFileMeta | null>>(Promise.resolve(null));
  const run = useRef(0);

  const reset = () => {
    run.current++;
    if (preview) URL.revokeObjectURL(preview);
    setFile(null);
    setPreview(null);
    setForm(null);
    setReading(false);
    setReadError(null);
    setDrive({state: 'idle'});
    setSaving(false);
    setError(null);
  };
  useEffect(() => {
    if (!open) reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const sendToDrive = (f: File, me: number) => {
    setDrive({state: 'sending', fraction: 0});
    driveJob.current = uploadToDrive(new File([f], driveName(f), {type: f.type || 'image/jpeg'}), INVOICE_FOLDER, fraction => {
      if (run.current === me) setDrive({state: 'sending', fraction});
    })
      .then(meta => {
        if (run.current === me) setDrive({state: 'done', file: meta});
        return meta;
      })
      .catch(e => {
        if (run.current === me) setDrive({state: 'failed', error: e instanceof Error ? e.message : 'Google Drive did not take the picture'});
        return null;
      });
  };

  const choose = async (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return setError('Choose a picture (JPG, PNG or WEBP).');
    reset();
    const me = run.current;
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setForm(toForm());
    setReading(true);
    sendToDrive(f, me);
    thumb.current = previewOf(f).catch(() => null);
    try {
      // Gemini reads a 2048px copy: sharp enough for small print, small enough to send quickly
      const small = await shrink(f, 2048, 0.85).catch(() => f);
      const body = new FormData();
      body.append('file', small, 'invoice.jpg');
      const res = await api<{data: Record<string, unknown>}>('/api/invoices/scan', {method: 'POST', body});
      if (run.current === me) setForm(prev => ({...toForm(res.data), ...pickTyped(prev)}));
    } catch (e) {
      if (run.current === me) setReadError(e instanceof Error ? e.message : 'Could not read the invoice');
    } finally {
      if (run.current === me) setReading(false);
    }
  };

  const save = async (withoutPicture = false) => {
    if (!form) return;
    setSaving(true);
    setError(null);
    try {
      const meta = file && !withoutPicture ? await driveJob.current : null;
      if (file && !withoutPicture && !meta) {
        setSaving(false);
        return;
      }
      const body = {
        ...form,
        thumb: file ? await thumb.current : null,
        drive: meta ? {id: meta.id, name: meta.name, mimeType: meta.mimeType, webViewLink: meta.webViewLink} : null,
      };
      const res = await api<{data: Invoice}>('/api/invoices', {method: 'POST', json: body});
      onSaved(res.data);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the invoice');
      setSaving(false);
    }
  };

  const driveFailed = drive.state === 'failed';
  return (
    <Sheet open={open} onClose={onClose} title="Add invoice" wide={!!form}>
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={e => choose(e.target.files?.[0])} />
      <input ref={pickInput} type="file" accept="image/*" className="hidden" onChange={e => choose(e.target.files?.[0])} />

      {!form ? (
        <div
          className={`rounded-2xl border-2 border-dashed p-6 text-center transition ${dragging ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200'}`}
          onDragOver={e => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={e => {
            e.preventDefault();
            setDragging(false);
            choose(e.dataTransfer.files?.[0]);
          }}>
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <Sparkles size={22} />
          </span>
          <p className="mt-3 text-[15px] font-semibold text-slate-900">Snap or drop a bill</p>
          <p className="mx-auto mt-1 max-w-xs text-[13px] text-slate-500">Gemini fills in the details. The picture is saved to your Google Drive, in “{INVOICE_FOLDER}”.</p>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <button type="button" className={primaryBtn} onClick={() => cameraInput.current?.click()}>
              <Camera size={17} /> Take photo
            </button>
            <button type="button" className={ghostBtn} onClick={() => pickInput.current?.click()}>
              <ImagePlus size={17} /> Choose picture
            </button>
          </div>
          <button type="button" className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 hover:text-slate-800" onClick={() => setForm(toForm())}>
            <PenLine size={14} /> Type it in instead
          </button>
          {error && <p className="mt-3 text-[13px] text-[#b4233b]">{error}</p>}
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-[minmax(0,15rem)_1fr]">
          {preview && (
            <div className="space-y-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="The invoice" className="max-h-72 w-full rounded-2xl border border-slate-200 bg-slate-50 object-contain sm:max-h-[26rem]" />
              <DriveLine drive={drive} onRetry={() => file && sendToDrive(file, run.current)} />
              <button type="button" className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-slate-500 hover:text-slate-800" onClick={reset}>
                <RotateCcw size={13} /> Use another picture
              </button>
            </div>
          )}
          <div>
            {reading && (
              <p className="mb-3 flex items-center gap-2 rounded-xl bg-indigo-50 px-3 py-2 text-[13px] text-indigo-800" role="status">
                <Loader2 className="animate-spin" size={15} /> Gemini is reading the invoice…
              </p>
            )}
            {readError && (
              <p className="mb-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[13px] text-amber-900" role="alert">
                <TriangleAlert className="mt-0.5 shrink-0" size={15} /> {readError} You can fill it in yourself.
              </p>
            )}
            <InvoiceFields value={form} onChange={setForm} disabled={saving} />
            {error && <p className="mt-3 text-[13px] text-[#b4233b]">{error}</p>}
            {driveFailed && (
              <p className="mt-3 text-[13px] text-[#b4233b]">
                The picture didn’t reach Google Drive: {drive.error}{' '}
                <button type="button" className="font-semibold underline" onClick={() => save(true)} disabled={saving}>
                  Save without the picture
                </button>
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className={ghostBtn} onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button type="button" className={primaryBtn} onClick={() => save()} disabled={saving || reading || driveFailed}>
                {saving ? <Loader2 className="animate-spin" size={16} /> : <Check size={16} />}
                {saving && drive.state === 'sending' ? 'Finishing upload…' : 'Save invoice'}
              </button>
            </div>
          </div>
        </div>
      )}
    </Sheet>
  );
}

/** Whatever was typed while Gemini was reading wins over what it read. */
function pickTyped(prev: InvoiceForm | null): Partial<InvoiceForm> {
  if (!prev) return {};
  const blank = toForm();
  return Object.fromEntries(Object.entries(prev).filter(([k, v]) => v !== blank[k as keyof InvoiceForm])) as Partial<InvoiceForm>;
}

function DriveLine({drive, onRetry}: {drive: Drive; onRetry: () => void}) {
  if (drive.state === 'sending')
    return (
      <p className="flex items-center gap-2 text-[12.5px] text-slate-500">
        <CloudUpload size={14} /> Saving to Google Drive… {Math.round(drive.fraction * 100)}%
      </p>
    );
  if (drive.state === 'done')
    return (
      <p className="flex items-center gap-2 text-[12.5px] text-[#0a8754]">
        <Check size={14} /> Saved to Google Drive
      </p>
    );
  if (drive.state === 'failed')
    return (
      <button type="button" className="flex items-center gap-2 text-left text-[12.5px] font-medium text-[#b4233b]" onClick={onRetry}>
        <TriangleAlert size={14} /> Not in Drive yet. Try again
      </button>
    );
  return null;
}
