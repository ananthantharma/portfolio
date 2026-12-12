/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';
import {X} from 'lucide-react';
import {ReactNode, useEffect, useRef, useState} from 'react';

import {pct} from '@/lib/stocks/calc';

export const UP = '#3ddc97';
export const DOWN = '#ff6b81';

export const tone = (n: number | null | undefined) => (n == null || n === 0 ? 'text-slate-400' : n > 0 ? 'text-[#3ddc97]' : 'text-[#ff6b81]');

/** "+1.24%" in green or red, optionally as a filled pill */
export function Change({value, pill, children}: {value: number | null | undefined; pill?: boolean; children?: ReactNode}) {
  const up = (value ?? 0) > 0;
  const down = (value ?? 0) < 0;
  if (!pill) return <span className={`tabular-nums ${tone(value)}`}>{children ?? pct(value)}</span>;
  return (
    <span
      className={`inline-flex min-w-[4.6rem] justify-center rounded-lg px-2 py-1 text-[13px] font-semibold tabular-nums ${
        up ? 'bg-[#3ddc97]/15 text-[#3ddc97]' : down ? 'bg-[#ff6b81]/15 text-[#ff6b81]' : 'bg-white/5 text-slate-400'
      }`}>
      {children ?? pct(value)}
    </span>
  );
}

/** Company logo, or its first letters when Finnhub has none */
export function Logo({src, symbol, size = 40}: {src?: string | null; symbol: string; size?: number}) {
  const [broken, setBroken] = useState(false);
  const style = {width: size, height: size};
  if (src && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img alt="" className="shrink-0 rounded-xl bg-white object-contain p-1" onError={() => setBroken(true)} src={src} style={style} />
    );
  }
  return (
    <span className="flex shrink-0 items-center justify-center rounded-xl bg-indigo-400/15 text-[12px] font-bold text-indigo-200" style={style}>
      {symbol.slice(0, 2)}
    </span>
  );
}

/** Tiny line of recent closes. Coloured by direction over the period shown. */
export function Spark({points, width = 72, height = 28}: {points: number[]; width?: number; height?: number}) {
  if (points.length < 2) return <span className="block text-center text-[10px] text-slate-600" style={{width}}>—</span>;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${((i / (points.length - 1)) * width).toFixed(1)},${(height - 2 - ((p - min) / span) * (height - 4)).toFixed(1)}`).join(' ');
  const color = points[points.length - 1] >= points[0] ? UP : DOWN;
  return (
    <svg aria-hidden className="shrink-0 overflow-visible" height={height} viewBox={`0 0 ${width} ${height}`} width={width}>
      <path d={d} fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} />
    </svg>
  );
}

/** Pill-style segmented control */
export function Segmented<T extends string>({options, value, onChange, size = 'md', label}: {options: readonly T[] | {value: T; label: string}[]; value: T; onChange: (v: T) => void; size?: 'sm' | 'md'; label: string}) {
  const opts = (options as (T | {value: T; label: string})[]).map(o => (typeof o === 'string' ? {value: o, label: o} : o));
  return (
    <div aria-label={label} className="flex gap-1 overflow-x-auto rounded-xl bg-white/[0.04] p-1 [scrollbar-width:none]" role="tablist">
      {opts.map(o => (
        <button
          key={o.value}
          aria-selected={o.value === value}
          className={`shrink-0 grow rounded-lg font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300 ${
            size === 'sm' ? 'px-1.5 py-1 text-[12px] sm:px-2.5' : 'px-2 py-1.5 text-[13px]'
          } ${o.value === value ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-slate-200'}`}
          onClick={() => onChange(o.value)}
          role="tab"
          type="button">
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Bottom sheet on phones, centred dialog on larger screens */
export function Sheet({open, onClose, title, children}: {open: boolean; onClose: () => void; title: string; children: ReactNode}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    setTimeout(() => panel.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus(), 30);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      prev?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div aria-label={title} aria-modal className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog">
      <button aria-label="Close" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} tabIndex={-1} type="button" />
      <div
        ref={panel}
        className="st-sheet relative max-h-[92svh] w-full overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0f1424] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 shadow-2xl sm:max-w-md sm:rounded-3xl sm:pb-5">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/15 sm:hidden" />
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-[17px] font-semibold text-white">{title}</h2>
          <button aria-label="Close" className="rounded-full p-1.5 text-slate-400 hover:bg-white/10 hover:text-white" onClick={onClose} type="button">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const inputCls =
  'w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-[15px] text-white placeholder:text-slate-500 focus:border-indigo-300/60 focus:outline-none focus:ring-2 focus:ring-indigo-400/20';
export const labelCls = 'mb-1.5 block text-[12.5px] font-medium text-slate-400';
export const primaryBtn =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-400 px-4 py-2.5 text-[14px] font-semibold text-[#0b0f1d] transition hover:bg-indigo-300 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300';
export const ghostBtn =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-[14px] font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300';
export const card = 'rounded-3xl border border-white/[0.07] bg-[#0d1220]';

/** "5 min ago", "3 h ago", "Dec 4" */
export function ago(iso: string | null | undefined) {
  if (!iso) return 'never';
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString('en-US', {month: 'short', day: 'numeric'});
}

export const shortDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric'});

/** Small toast at the bottom of the screen */
export function useToast() {
  const [msg, setMsg] = useState<{text: string; bad?: boolean} | null>(null);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 4000);
    return () => clearTimeout(t);
  }, [msg]);
  const node = msg ? (
    <div
      aria-live="polite"
      className={`fixed inset-x-4 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-[60] mx-auto max-w-sm rounded-2xl border px-4 py-3 text-[14px] shadow-2xl sm:bottom-6 ${
        msg.bad ? 'border-[#ff6b81]/30 bg-[#2a1220] text-[#ffc2cc]' : 'border-white/10 bg-[#1a2135] text-white'
      }`}
      role="status">
      {msg.text}
    </div>
  ) : null;
  return {toast: (text: string, bad = false) => setMsg({text, bad}), toastNode: node};
}

/** JSON fetch that turns API errors into thrown messages */
export async function api<T>(url: string, init?: RequestInit & {json?: unknown}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: init?.json !== undefined ? {'Content-Type': 'application/json'} : init?.headers,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), {status: res.status, data});
  return data as T;
}
