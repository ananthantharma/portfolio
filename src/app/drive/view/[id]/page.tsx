'use client';
/* eslint-disable react-memo/require-usememo, react-memo/require-memo, react/jsx-sort-props */
import {AlertCircle, ArrowDownToLine, ExternalLink, FileText, Loader2} from 'lucide-react';
import Link from 'next/link';
import {useParams, useSearchParams} from 'next/navigation';
import React, {Suspense, useEffect, useState} from 'react';

import {isInlineSafe} from '@/lib/driveFiles';
import {driveFileInfo, DriveServedFile, fetchDriveFile, saveBlob} from '@/lib/driveTransfer';

/**
 * Opens a Google Drive file inside this site. The bytes come through this site's server, so it works
 * on computers where Google Drive is blocked. ?embed=1 shows just the file (for preview panes).
 */

const sizeOf = (n?: number | null) =>
  !n ? '' : n < 1024 ? `${n} B` : n < 1024 ** 2 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 ** 2).toFixed(n < 10 * 1024 ** 2 ? 1 : 0)} MB`;

function Viewer() {
  const params = useParams();
  const search = useSearchParams();
  const raw = params?.id;
  const id = (Array.isArray(raw) ? raw[0] : raw) || '';
  const embed = search?.get('embed') === '1';

  const [info, setInfo] = useState<DriveServedFile | null>(null);
  const [url, setUrl] = useState('');
  const [blob, setBlob] = useState<Blob | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [needsSignIn, setNeedsSignIn] = useState(false);

  useEffect(() => {
    if (!id) return undefined;
    let cancelled = false;
    let objectUrl = '';
    (async () => {
      try {
        const meta = await driveFileInfo(id);
        if (cancelled) return;
        setInfo(meta);
        document.title = meta.name;
        // Only safe kinds are shown here; everything else just gets a Download button
        if (!isInlineSafe(meta.mimeType)) return;
        const {blob: b} = await fetchDriveFile(id, {info: meta, onProgress: f => !cancelled && setProgress(f)});
        if (cancelled) return;
        setBlob(b);
        if (/^text\//.test(meta.mimeType)) setText(await b.text());
        else {
          objectUrl = URL.createObjectURL(b);
          setUrl(objectUrl);
        }
      } catch (e) {
        if (cancelled) return;
        const message = e instanceof Error ? e.message : 'Could not open this file.';
        setError(message);
        setNeedsSignIn(/sign in|sign out/i.test(message));
      }
    })();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);

  const [saving, setSaving] = useState(false);
  const download = async (format?: string) => {
    if (!info) return;
    setSaving(true);
    try {
      if (blob && !format) saveBlob(blob, info.name);
      else {
        const {blob: b, info: got} = await fetchDriveFile(id, {format});
        saveBlob(b, got.name);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not download.');
    } finally {
      setSaving(false);
    }
  };

  const mime = info?.mimeType || '';
  const loading = !error && (!info || (isInlineSafe(mime) && !url && text === null));

  const body = error ? (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <AlertCircle className="h-8 w-8 text-rose-400" />
      <p className="max-w-md text-[14px] font-medium text-stone-700">{error}</p>
      {needsSignIn && (
        <Link className="rounded-xl bg-stone-900 px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-stone-800" href="/login">
          Go to sign in
        </Link>
      )}
    </div>
  ) : loading ? (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-[13px] text-stone-500">
      <Loader2 className="h-6 w-6 animate-spin text-stone-400" />
      {info?.size && info.size > 4 * 1024 * 1024 ? `Loading ${Math.round(progress * 100)}% of ${sizeOf(info.size)}` : 'Opening…'}
    </div>
  ) : text !== null ? (
    <pre className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap bg-white p-6 font-mono text-[12.5px] leading-relaxed text-stone-800">{text}</pre>
  ) : mime.startsWith('image/') ? (
    <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt={info?.name || ''} className="max-h-full max-w-full rounded-lg object-contain shadow-sm" src={url} />
    </div>
  ) : mime.startsWith('video/') ? (
    <div className="flex min-h-0 flex-1 items-center justify-center bg-black">
      <video className="max-h-full max-w-full" controls src={url} />
    </div>
  ) : mime.startsWith('audio/') ? (
    <div className="flex flex-1 items-center justify-center p-6">
      <audio controls src={url} />
    </div>
  ) : url ? (
    <iframe className="min-h-0 w-full flex-1 border-0 bg-white" src={url} title={info?.name || 'File'} />
  ) : (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <FileText className="h-9 w-9 text-stone-300" />
      <p className="text-[14px] font-semibold text-stone-700">{info?.name}</p>
      <p className="text-[12.5px] text-stone-500">This kind of file can’t be shown here. Download it to open it on your computer.</p>
      <button
        type="button"
        disabled={saving}
        onClick={() => void download()}
        className="mt-1 flex items-center gap-1.5 rounded-xl bg-stone-900 px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-stone-800 disabled:opacity-60">
        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDownToLine className="h-4 w-4" />}
        Download{info?.size ? ` (${sizeOf(info.size)})` : ''}
      </button>
    </div>
  );

  if (embed) return <div className="flex h-screen flex-col bg-stone-100">{body}</div>;

  return (
    <div className="flex h-screen flex-col bg-stone-100">
      <header className="flex items-center gap-3 border-b border-stone-200 bg-white px-4 py-2.5">
        <FileText className="h-5 w-5 flex-shrink-0 text-stone-400" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[14px] font-semibold text-stone-900">{info?.name || (error ? 'Could not open the file' : 'Opening…')}</h1>
          <p className="text-[11.5px] text-stone-500">
            {[sizeOf(info?.size), info?.exported ? 'Converted from Google Drive' : 'From your Google Drive'].filter(Boolean).join(' · ')}
          </p>
        </div>
        {info && info.formats.length > 1 && (
          <select
            aria-label="Download as"
            className="hidden rounded-lg border border-stone-200 bg-white py-1.5 pl-2 pr-7 text-[12.5px] text-stone-700 sm:block"
            defaultValue=""
            onChange={e => {
              const f = e.target.value;
              e.target.value = '';
              if (f) void download(f);
            }}>
            <option value="" disabled>
              Download as…
            </option>
            {info.formats.map(f => (
              <option key={f.mime} value={f.mime}>
                .{f.ext}
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          disabled={!info || saving}
          onClick={() => void download()}
          className="flex items-center gap-1.5 rounded-lg bg-stone-900 px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-stone-800 disabled:opacity-50">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDownToLine className="h-4 w-4" />}
          Download
        </button>
        {info?.driveLink && (
          <a
            href={info.driveLink}
            rel="noopener noreferrer"
            target="_blank"
            title="Open in Google Drive (needs Google Drive to be reachable from this computer)"
            className="hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium text-stone-500 hover:bg-stone-100 hover:text-stone-800 sm:flex">
            <ExternalLink className="h-4 w-4" />
            Google Drive
          </a>
        )}
      </header>
      {body}
    </div>
  );
}

export default function DriveViewPage() {
  return (
    <Suspense fallback={null}>
      <Viewer />
    </Suspense>
  );
}
