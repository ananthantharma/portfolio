'use client';
/* eslint-disable react-memo/require-usememo -- a window of handlers, as in BookmarkListModal */

import {ArrowUpTrayIcon, DocumentIcon, LightBulbIcon, PaperClipIcon, PencilSquareIcon, TrashIcon, XMarkIcon} from '@heroicons/react/24/outline';
import {memo, useCallback, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';

import {REMEMBER_MAX_FILE, type RememberDto, type RememberFileDto} from '@/lib/remember';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

const fileUrl = (item: RememberDto, f: RememberFileDto) => `/api/remember/${item.id}/files/${f.id}`;
const isPicture = (f: RememberFileDto) => ['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(f.mime);
const UNDO_MS = 6000;

const ago = (iso: string): string => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, {day: 'numeric', month: 'short'});
};

const size = (n: number) =>
  n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;

/** Text with web addresses made into links. */
const Linked = memo(function Linked({text}: {text: string}) {
  const parts = text.split(/(https?:\/\/[^\s<>"]+)/g);
  return (
    <>
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a className="text-[#5f7d52] underline underline-offset-2 hover:text-[#40583a]" href={p} key={i} rel="noopener noreferrer" target="_blank">
            {p}
          </a>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
});

const json = async <T,>(res: Response): Promise<T> => {
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.success === false) throw new Error(body.error || `Request failed (${res.status})`);
  return body.data as T;
};

/** Remember: park words, pictures or any file quickly; the phone app shares the same list. */
const RememberModal = memo(function RememberModal({isOpen, onClose}: Props) {
  const [mounted, setMounted] = useState(false);
  const [items, setItems] = useState<RememberDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [pending, setPending] = useState<Array<{file: File; preview: string | null}>>([]);
  const [saving, setSaving] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{id: string; text: string} | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [undo, setUndo] = useState<{item: RememberDto; index: number} | null>(null);
  const [dragging, setDragging] = useState(false);
  const undoTimer = useRef<ReturnType<typeof setTimeout>>();
  const box = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const addTo = useRef<string | null>(null);

  useEffect(() => setMounted(true), []);

  const load = useCallback(async () => {
    try {
      setItems(await json<RememberDto[]>(await fetch('/api/remember', {cache: 'no-store'})));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    void load();
    setTimeout(() => box.current?.focus(), 50);
  }, [isOpen, load]);

  /** A delete waiting for its Undo window: sent now. */
  const flushDelete = useCallback(() => {
    clearTimeout(undoTimer.current);
    setUndo(u => {
      if (u) void fetch(`/api/remember/${u.item.id}`, {method: 'DELETE'});
      return null;
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editing) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose, editing]);

  useEffect(() => () => flushDelete(), [flushDelete]);
  useEffect(() => {
    if (!isOpen) flushDelete();
  }, [isOpen, flushDelete]);

  const tooBig = (files: File[]) => {
    const big = files.find(f => f.size > REMEMBER_MAX_FILE);
    if (big) setError(`“${big.name}” is over 4 MB. Put big files in Google Drive and park the link instead.`);
    return !!big;
  };

  const addPending = (files: File[]) => {
    if (!files.length || tooBig(files)) return;
    setError(null);
    setPending(p => [...p, ...files.map(file => ({file, preview: file.type.startsWith('image/') ? URL.createObjectURL(file) : null}))].slice(0, 10));
  };

  /** The box empties at once so the next thing can be typed while this one saves; on failure it comes back. */
  const park = async () => {
    const words = text;
    const files = pending;
    if (!words.trim() && files.length === 0) return;
    setText('');
    setPending([]);
    setSaving(s => s + 1);
    box.current?.focus();
    try {
      const form = new FormData();
      form.append('text', words);
      files.forEach(({file}) => form.append('file', file, file.name || 'Pasted picture.png'));
      const item = await json<RememberDto>(await fetch('/api/remember', {method: 'POST', body: form}));
      setItems(list => [item, ...list]);
      files.forEach(p => p.preview && URL.revokeObjectURL(p.preview));
      setError(null);
    } catch (e) {
      setText(t => (t.trim() ? t : words));
      setPending(p => (p.length ? p : files));
      setError(`Not saved: ${(e as Error).message}`);
    } finally {
      setSaving(s => s - 1);
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    const {id, text: t} = editing;
    setEditing(null);
    const before = items.find(i => i.id === id);
    if (!before || before.text === t.trim()) return;
    setItems(list => list.map(i => (i.id === id ? {...i, text: t.trim()} : i)));
    try {
      const saved = await json<RememberDto>(await fetch(`/api/remember/${id}`, {method: 'PATCH', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({text: t})}));
      setItems(list => list.map(i => (i.id === id ? saved : i)));
    } catch (e) {
      setItems(list => list.map(i => (i.id === id ? before : i)));
      setError((e as Error).message);
    }
  };

  const addFiles = async (id: string, files: File[]) => {
    if (!files.length || tooBig(files)) return;
    setBusy(id);
    try {
      const form = new FormData();
      files.forEach(f => form.append('file', f, f.name || 'Pasted picture.png'));
      const saved = await json<RememberDto>(await fetch(`/api/remember/${id}/files`, {method: 'POST', body: form}));
      setItems(list => list.map(i => (i.id === id ? saved : i)));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const removeFile = async (item: RememberDto, f: RememberFileDto) => {
    setItems(list => list.map(i => (i.id === item.id ? {...i, files: i.files.filter(x => x.id !== f.id)} : i)));
    try {
      await json(await fetch(fileUrl(item, f), {method: 'DELETE'}));
    } catch (e) {
      setError((e as Error).message);
      void load();
    }
  };

  const remove = (item: RememberDto) => {
    flushDelete();
    const index = items.findIndex(i => i.id === item.id);
    setItems(list => list.filter(i => i.id !== item.id));
    setUndo({item, index});
    undoTimer.current = setTimeout(flushDelete, UNDO_MS);
  };

  const undoDelete = () => {
    clearTimeout(undoTimer.current);
    if (!undo) return;
    const {item, index} = undo;
    setItems(list => [...list.slice(0, index), item, ...list.slice(index)]);
    setUndo(null);
  };

  if (!isOpen || !mounted) return null;

  const dropProps = {
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      setDragging(true);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDragging(false);
    },
    onDrop: (e: React.DragEvent) => {
      if (!e.dataTransfer.files?.length) return;
      e.preventDefault();
      setDragging(false);
      addPending([...e.dataTransfer.files]);
    },
  };

  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-start justify-center bg-zinc-900/30 p-4 pt-[6vh] backdrop-blur-[2px]" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div aria-label="Remember" aria-modal="true" className="flex max-h-[86vh] w-full max-w-[720px] flex-col overflow-hidden rounded-2xl bg-[#fbf8f3] shadow-2xl ring-1 ring-black/5" role="dialog">
        <header className="flex items-center gap-3 border-b border-zinc-200/70 px-5 py-3.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f3e3d6] text-[#b4552d]">
            <LightBulbIcon className="h-[18px] w-[18px]" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold text-zinc-900">Remember</h2>
            <p className="text-[12px] text-zinc-500">Park it now, sort it later. Your phone shares this list.</p>
          </div>
          <span className="text-[12px] tabular-nums text-zinc-400">{items.length} waiting</span>
          <button aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900" onClick={onClose} type="button">
            <XMarkIcon className="h-5 w-5" />
          </button>
        </header>

        <div className={`border-b border-zinc-200/70 px-5 py-4 ${dragging ? 'bg-[#eef3ea]' : ''}`} {...dropProps}>
          <div className="rounded-xl bg-white shadow-[0_1px_2px_rgba(0,0,0,0.05)] ring-1 ring-zinc-200 focus-within:ring-2 focus-within:ring-[#c9d8bf]">
            <textarea
              className="block max-h-48 min-h-[64px] w-full resize-y rounded-t-xl border-0 bg-transparent px-3.5 py-3 text-[14px] text-zinc-900 outline-none placeholder:text-zinc-400"
              onChange={e => setText(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  void park();
                }
              }}
              onPaste={e => {
                const files = [...e.clipboardData.files];
                if (files.length) {
                  e.preventDefault();
                  addPending(files);
                }
              }}
              placeholder="Park something… paste a picture or drop any file here"
              ref={box}
              value={text}
            />
            {pending.length > 0 && (
              <div className="flex flex-wrap gap-2 px-3.5 pb-2">
                {pending.map(({file: f, preview}, i) => (
                  <span className="flex max-w-[220px] items-center gap-1.5 rounded-lg bg-zinc-100 py-1 pl-2 pr-1 text-[12px] text-zinc-700" key={i}>
                    {preview ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img alt="" className="h-6 w-6 rounded object-cover" src={preview} />
                    ) : (
                      <DocumentIcon className="h-4 w-4 shrink-0" />
                    )}
                    <span className="truncate">{f.name || 'Pasted picture'}</span>
                    <button
                      aria-label={`Remove ${f.name}`}
                      className="rounded p-0.5 hover:bg-zinc-200"
                      onClick={() => {
                        if (preview) URL.revokeObjectURL(preview);
                        setPending(p => p.filter((_, j) => j !== i));
                      }}
                      type="button">
                      <XMarkIcon className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2 border-t border-zinc-100 px-2 py-1.5">
              <button
                className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                onClick={() => {
                  addTo.current = null;
                  picker.current?.click();
                }}
                type="button">
                <PaperClipIcon className="h-4 w-4" />
                Add files
              </button>
              <span className="flex-1 text-right text-[11px] text-zinc-400">{saving > 0 ? 'Saving…' : 'Ctrl+Enter'}</span>
              <button
                className="h-8 rounded-lg bg-[#b4552d] px-4 text-[13px] font-semibold text-white shadow-sm hover:bg-[#9c4724] disabled:opacity-40"
                disabled={!text.trim() && pending.length === 0}
                onClick={() => void park()}
                type="button">
                Park it
              </button>
            </div>
          </div>
          {error && <p className="mt-2 text-[12px] text-[#b4552d]">{error}</p>}
        </div>

        <input
          className="hidden"
          multiple
          onChange={e => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            if (addTo.current) void addFiles(addTo.current, files);
            else addPending(files);
          }}
          ref={picker}
          type="file"
        />

        <ul className="flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
          {loading && <li className="py-10 text-center text-[13px] text-zinc-400">Loading…</li>}
          {!loading && items.length === 0 && (
            <li className="py-12 text-center">
              <p className="text-[14px] font-medium text-zinc-700">Nothing parked</p>
              <p className="mt-1 text-[12px] text-zinc-500">Things you park here or on your phone wait until you sort them.</p>
            </li>
          )}
          {items.map(item => {
            const pictures = item.files.filter(isPicture);
            const others = item.files.filter(f => !isPicture(f));
            const isEditing = editing?.id === item.id;
            return (
              <li
                className="group rounded-xl bg-white p-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.05)] ring-1 ring-zinc-200/80"
                data-testid="remember-item"
                key={item.id}
                onDragOver={e => e.dataTransfer.types.includes('Files') && e.preventDefault()}
                onDrop={e => {
                  if (!e.dataTransfer.files?.length) return;
                  e.preventDefault();
                  e.stopPropagation();
                  void addFiles(item.id, [...e.dataTransfer.files]);
                }}>
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <textarea
                        autoFocus
                        className="block min-h-[72px] w-full resize-y rounded-lg border border-zinc-200 px-2.5 py-2 text-[14px] outline-none focus:border-[#7d9b70] focus:ring-2 focus:ring-[#e0e7d9]"
                        onBlur={() => void saveEdit()}
                        onChange={e => setEditing({id: item.id, text: e.target.value})}
                        onKeyDown={e => {
                          if (e.key === 'Escape') {
                            e.stopPropagation();
                            setEditing(null);
                          }
                          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void saveEdit();
                        }}
                        value={editing.text}
                      />
                    ) : item.text ? (
                      <p className="cursor-text whitespace-pre-wrap break-words text-[14px] leading-relaxed text-zinc-800" onDoubleClick={() => setEditing({id: item.id, text: item.text})}>
                        <Linked text={item.text} />
                      </p>
                    ) : null}
                    {pictures.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {pictures.map(f => (
                          <div className="relative" key={f.id}>
                            <a href={fileUrl(item, f)} rel="noopener noreferrer" target="_blank">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img alt={f.name} className="h-28 max-w-[220px] rounded-lg object-cover ring-1 ring-zinc-200" loading="lazy" src={fileUrl(item, f)} />
                            </a>
                            <button
                              aria-label={`Remove ${f.name}`}
                              className="absolute right-1 top-1 hidden rounded-md bg-white/90 p-0.5 text-zinc-600 shadow group-hover:block hover:text-zinc-900"
                              onClick={() => void removeFile(item, f)}
                              type="button">
                              <XMarkIcon className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    {others.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {others.map(f => (
                          <span className="flex max-w-[260px] items-center gap-1.5 rounded-lg bg-zinc-50 py-1 pl-2 pr-1 text-[12px] text-zinc-700 ring-1 ring-zinc-200" key={f.id}>
                            <DocumentIcon className="h-4 w-4 shrink-0 text-zinc-500" />
                            <a className="truncate hover:underline" href={fileUrl(item, f)} rel="noopener noreferrer" target="_blank" title={f.name}>
                              {f.name}
                            </a>
                            <span className="shrink-0 text-zinc-400">{size(f.size)}</span>
                            <button aria-label={`Remove ${f.name}`} className="hidden rounded p-0.5 hover:bg-zinc-200 group-hover:block" onClick={() => void removeFile(item, f)} type="button">
                              <XMarkIcon className="h-3.5 w-3.5" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    <p className="mt-2 text-[11px] text-zinc-400">
                      {ago(item.createdAt)}
                      {item.clientId ? ' · from phone' : ''}
                      {busy === item.id ? ' · adding…' : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
                    <button aria-label="Edit" className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900" onClick={() => setEditing({id: item.id, text: item.text})} title="Edit" type="button">
                      <PencilSquareIcon className="h-4 w-4" />
                    </button>
                    <button
                      aria-label="Add files"
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                      onClick={() => {
                        addTo.current = item.id;
                        picker.current?.click();
                      }}
                      title="Add files"
                      type="button">
                      <ArrowUpTrayIcon className="h-4 w-4" />
                    </button>
                    <button aria-label="Delete" className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 hover:bg-red-50 hover:text-red-600" onClick={() => remove(item)} title="Delete" type="button">
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        {undo && (
          <div className="flex items-center gap-3 border-t border-zinc-200/70 bg-zinc-900 px-5 py-2.5 text-[13px] text-white">
            <span className="flex-1">Deleted</span>
            <button className="font-semibold text-[#f3c9ae] hover:text-white" onClick={undoDelete} type="button">
              Undo
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
});

export default RememberModal;
