/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';

import {Check} from 'lucide-react';
import {useState} from 'react';

import type {PriceMode, RefreshResult} from '@/lib/stocks/store';

import {ago, api, Sheet} from './ui';

export interface SourceInfo {
  mode: PriceMode;
  finnhub: boolean;
  tiingo: boolean;
  twelvedata: boolean;
  canChange: boolean;
  tiingoUsed: number;
  twelveUsed: number;
}

type Service = 'finnhub' | 'tiingo' | 'twelvedata';
const OPTIONS: {value: PriceMode; label: string; text: string; needs?: Service}[] = [
  {value: 'auto', label: 'Automatic', text: 'Finnhub first. Tiingo, then Twelve Data, fill in when Finnhub is out of calls, not answering, or has no price for a stock.'},
  {value: 'finnhub', label: 'Finnhub only', text: 'No backups.', needs: 'finnhub'},
  {value: 'tiingo', label: 'Tiingo only', text: 'Up to 45 stocks an hour on the free plan.', needs: 'tiingo'},
  {value: 'twelvedata', label: 'Twelve Data only', text: 'Up to 7 stocks per update and 750 a day on the free plan.', needs: 'twelvedata'},
];

const KEY_NAME: Record<Service, string> = {finnhub: 'FINNHUB_API_KEY', tiingo: 'TIINGO_API_KEY', twelvedata: 'TWELVEDATA_API_KEY'};

/** Where prices come from: shows which services are connected and lets the admin pick one. */
export function SourceSheet({open, onClose, info, last, onChanged}: {open: boolean; onClose: () => void; info: SourceInfo; last: RefreshResult | null; onChanged: (mode: PriceMode) => void}) {
  const [saving, setSaving] = useState<PriceMode | null>(null);
  const [error, setError] = useState('');

  async function choose(mode: PriceMode) {
    if (mode === info.mode) return;
    setSaving(mode);
    setError('');
    try {
      await api('/api/stocks/source', {method: 'PATCH', json: {mode}});
      onChanged(mode);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(null);
    }
  }

  return (
    <Sheet onClose={onClose} open={open} title="Price source">
      <p className="mb-3 text-[13px] leading-snug text-slate-400">For US stocks. Canadian stocks (.TO, .V) and the USD/CAD rate come from Yahoo Finance, which needs no key.</p>
      <div aria-label="Price source" className="space-y-2" role="radiogroup">
        {OPTIONS.map(o => {
          const missing = !!o.needs && !info[o.needs];
          const on = info.mode === o.value;
          const disabled = !info.canChange || missing || saving !== null;
          return (
            <button
              aria-checked={on}
              className={`flex w-full gap-3 rounded-2xl border p-4 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300 disabled:cursor-not-allowed ${
                on ? 'border-indigo-300/50 bg-indigo-400/10' : 'border-white/10 bg-white/[0.03] enabled:hover:bg-white/[0.06]'
              } ${disabled && !on ? 'opacity-55' : ''}`}
              disabled={disabled}
              key={o.value}
              onClick={() => choose(o.value)}
              role="radio"
              type="button">
              <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border ${on ? 'border-indigo-300 bg-indigo-400 text-[#0b0f1d]' : 'border-white/25'}`}>
                {on && <Check size={13} strokeWidth={3} />}
              </span>
              <span className="min-w-0">
                <span className="block text-[14.5px] font-semibold text-white">
                  {o.label}
                  {saving === o.value ? '…' : ''}
                </span>
                <span className="mt-0.5 block text-[13px] leading-snug text-slate-400">{missing ? `Add ${KEY_NAME[o.needs!]} in Vercel to use this.` : o.text}</span>
              </span>
            </button>
          );
        })}
      </div>
      {!info.canChange && <p className="mt-3 text-[12.5px] text-slate-400">Only the site admin can change this.</p>}
      {error && (
        <p className="mt-3 text-[13px] text-rose-300" role="alert">
          {error}
        </p>
      )}

      <dl className="mt-5 space-y-3 border-t border-white/[0.07] pt-4 text-[13px]">
        <Status label="Finnhub" ok={info.finnhub} text={info.finnhub ? 'Connected' : 'Not set up'} />
        <Status label="Tiingo" ok={info.tiingo} text={info.tiingo ? `Connected, ${info.tiingoUsed} of 50 calls used this hour` : 'Not set up'} />
        <Status label="Twelve Data" ok={info.twelvedata} text={info.twelvedata ? `Connected, ${info.twelveUsed} of 800 calls used today` : 'Not set up'} />
        <Status label="Yahoo Finance" ok text="Canadian stocks, exchange rate, history" />
        {last && (
          <div>
            <dt className="text-slate-500">Last update, {ago(last.at)}</dt>
            <dd className="mt-0.5 text-slate-200">{last.message}</dd>
          </div>
        )}
      </dl>
    </Sheet>
  );
}

function Status({label, ok, text}: {label: string; ok: boolean; text: string}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-slate-400">{label}</dt>
      <dd className="flex items-center gap-2 text-right text-slate-200">
        <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${ok ? 'bg-[#3ddc97]' : 'bg-slate-600'}`} />
        {text}
      </dd>
    </div>
  );
}
