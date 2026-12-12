/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';
import {Loader2, Plus, Search} from 'lucide-react';
import {FormEvent, useEffect, useState} from 'react';

import type {Txn, TxnType} from '@/lib/stocks/calc';
import {currencyOf, money} from '@/lib/stocks/calc';

import {api, ghostBtn, inputCls, labelCls, primaryBtn, Segmented, Sheet} from './ui';

export const ACCOUNT_SUGGESTIONS = ['TFSA', 'RRSP', 'FHSA', 'RESP', 'Non-registered', 'Margin'];
const today = () => new Date().toLocaleDateString('en-CA');

/* ─── Add a stock ─────────────────────────────────────────────────────── */
export function AddStockSheet({open, onClose, onAdded, following}: {open: boolean; onClose: () => void; onAdded: (symbol: string) => void; following: Set<string>}) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<{symbol: string; name: string; type: string; exchange?: string}[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) {
      setQ('');
      setResults([]);
      setError('');
    }
  }, [open]);

  useEffect(() => {
    const term = q.trim();
    if (!term) return setResults([]);
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const data = await api<{results: typeof results}>(`/api/stocks/search?q=${encodeURIComponent(term)}`);
        setResults(data.results);
        setError('');
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setSearching(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [q]);

  const add = async (symbol: string, name?: string) => {
    setBusy(symbol);
    setError('');
    try {
      await api('/api/stocks/follow', {method: 'POST', json: {symbol, name}});
      onAdded(symbol);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const typed = q.trim().toUpperCase();
  return (
    <Sheet onClose={onClose} open={open} title="Add a stock">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" size={17} />
        <input
          aria-label="Search by ticker or company"
          autoCapitalize="characters"
          className={`${inputCls} pl-10`}
          onChange={e => setQ(e.target.value)}
          placeholder="Ticker or company, e.g. COST or Costco"
          value={q}
        />
        {searching && <Loader2 className="absolute right-3.5 top-1/2 -translate-y-1/2 animate-spin text-slate-500" size={16} />}
      </div>
      {error && <p className="mt-3 rounded-xl bg-[#d1344b]/10 px-3 py-2 text-[13px] text-[#b4233b]">{error}</p>}
      <ul className="mt-3 divide-y divide-slate-100">
        {results.map(r => (
          <li key={r.symbol} className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-slate-900">{r.symbol}</p>
              <p className="truncate text-[12.5px] text-slate-500">
                {r.name}
                {r.exchange ? <span className="ml-1.5 rounded bg-slate-900/[0.06] px-1.5 py-0.5 text-[11px] text-slate-600">{r.exchange}</span> : null}
              </p>
            </div>
            {following.has(r.symbol) ? (
              <span className="text-[12.5px] text-slate-500">In your tracker</span>
            ) : (
              <button className={ghostBtn + ' !px-3 !py-1.5'} disabled={!!busy} onClick={() => add(r.symbol, r.name)} type="button">
                {busy === r.symbol ? <Loader2 className="animate-spin" size={15} /> : <Plus size={15} />}
                Add
              </button>
            )}
          </li>
        ))}
      </ul>
      {typed && !searching && !results.some(r => r.symbol === typed) && /^[A-Z0-9.-]{1,10}$/.test(typed) && !following.has(typed) && (
        <button className={`${primaryBtn} mt-3 w-full`} disabled={!!busy} onClick={() => add(typed)} type="button">
          {busy === typed ? <Loader2 className="animate-spin" size={16} /> : <Plus size={16} />}
          Add {typed}
        </button>
      )}
      <p className="mt-4 text-[12px] text-slate-500">US and Canadian stocks and ETFs. For Toronto listings, search the company or add .TO (RY.TO).</p>
    </Sheet>
  );
}

/* ─── Record a trade ──────────────────────────────────────────────────── */
const TYPES: {value: TxnType; label: string}[] = [
  {value: 'buy', label: 'Buy'},
  {value: 'sell', label: 'Sell'},
  {value: 'dividend', label: 'Dividend'},
  {value: 'split', label: 'Split'},
];

export function TxnSheet({
  open,
  onClose,
  onSaved,
  symbol,
  symbols,
  editing,
  accounts,
  currentPrice,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (msg: string) => void;
  /** Fixed symbol (on a stock's page); otherwise pick from `symbols` */
  symbol?: string;
  symbols?: string[];
  editing?: Txn | null;
  accounts: string[];
  currentPrice?: number;
}) {
  const [f, setF] = useState({symbol: '', type: 'buy' as TxnType, quantity: '', price: '', fees: '', date: today(), account: '', notes: ''});
  const cur = currencyOf(symbol ?? f.symbol);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (editing) {
      setF({
        symbol: editing.symbol,
        type: editing.type,
        quantity: editing.type === 'dividend' ? '' : String(editing.quantity),
        price: editing.type === 'split' ? '' : String(editing.price),
        fees: editing.fees ? String(editing.fees) : '',
        date: editing.date,
        account: editing.account,
        notes: editing.notes,
      });
    } else {
      setF(prev => ({symbol: symbol || prev.symbol || symbols?.[0] || '', type: 'buy', quantity: '', price: currentPrice ? currentPrice.toFixed(2) : '', fees: '', date: today(), account: prev.account, notes: ''}));
    }
  }, [open, editing, symbol, symbols, currentPrice]);

  const set = (k: keyof typeof f) => (e: {target: {value: string}}) => setF(prev => ({...prev, [k]: e.target.value}));
  const total = Number(f.quantity) * Number(f.price) + (f.type === 'buy' ? 1 : -1) * (Number(f.fees) || 0);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body = {...f, symbol: (symbol ?? f.symbol).toUpperCase()};
      if (editing) await api(`/api/stocks/transactions/${editing.id}`, {method: 'PATCH', json: body});
      else await api('/api/stocks/transactions', {method: 'POST', json: body});
      onSaved(editing ? 'Trade updated' : 'Trade added');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const isTrade = f.type === 'buy' || f.type === 'sell';
  return (
    <Sheet onClose={onClose} open={open} title={editing ? `Edit ${editing.symbol} trade` : symbol ? `Add ${symbol} trade` : 'Add a trade'}>
      <form className="space-y-4" onSubmit={submit}>
        <Segmented label="Trade type" onChange={v => setF(prev => ({...prev, type: v}))} options={TYPES} value={f.type} />
        {!symbol && !editing && (
          <div>
            <label className={labelCls} htmlFor="tx-symbol">
              Stock
            </label>
            <input className={inputCls} id="tx-symbol" list="tx-symbols" onChange={e => setF(p => ({...p, symbol: e.target.value.toUpperCase()}))} placeholder="AAPL or RY.TO" required value={f.symbol} />
            <datalist id="tx-symbols">{symbols?.map(s => <option key={s} value={s} />)}</datalist>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          {f.type !== 'dividend' && (
            <div>
              <label className={labelCls} htmlFor="tx-qty">
                {f.type === 'split' ? 'Split ratio' : 'Shares'}
              </label>
              <input className={inputCls} id="tx-qty" inputMode="decimal" min="0" onChange={set('quantity')} placeholder={f.type === 'split' ? '2 for 2-for-1' : '10'} required step="any" type="number" value={f.quantity} />
            </div>
          )}
          {f.type !== 'split' && (
            <div>
              <label className={labelCls} htmlFor="tx-price">
                {f.type === 'dividend' ? `Amount received (${cur})` : `Price per share (${cur})`}
              </label>
              <input className={inputCls} id="tx-price" inputMode="decimal" min="0" onChange={set('price')} placeholder="0.00" required step="any" type="number" value={f.price} />
            </div>
          )}
          <div>
            <label className={labelCls} htmlFor="tx-date">
              Date
            </label>
            <input className={inputCls + ' [color-scheme:light]'} id="tx-date" max={today()} onChange={set('date')} required type="date" value={f.date} />
          </div>
          {f.type !== 'split' && (
            <div>
              <label className={labelCls} htmlFor="tx-fees">
                {f.type === 'dividend' ? `Tax withheld (${cur})` : `Fees (${cur})`}
              </label>
              <input className={inputCls} id="tx-fees" inputMode="decimal" min="0" onChange={set('fees')} placeholder="0.00" step="any" type="number" value={f.fees} />
            </div>
          )}
        </div>
        <div>
          <label className={labelCls} htmlFor="tx-account">
            Account (optional)
          </label>
          <input className={inputCls} id="tx-account" list="tx-accounts" onChange={set('account')} placeholder="TFSA, RRSP…" value={f.account} />
          <datalist id="tx-accounts">
            {Array.from(new Set([...accounts, ...ACCOUNT_SUGGESTIONS])).map(a => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </div>
        <div>
          <label className={labelCls} htmlFor="tx-notes">
            Note (optional)
          </label>
          <input className={inputCls} id="tx-notes" maxLength={500} onChange={set('notes')} value={f.notes} />
        </div>
        {isTrade && Number.isFinite(total) && total > 0 && (
          <p className="text-[13px] text-slate-500">
            {f.type === 'buy' ? 'Total cost' : 'Proceeds'}: <span className="font-semibold tabular-nums text-slate-900">{money(total, {currency: cur})}</span>
          </p>
        )}
        {error && <p className="rounded-xl bg-[#d1344b]/10 px-3 py-2 text-[13px] text-[#b4233b]">{error}</p>}
        <button className={`${primaryBtn} w-full`} disabled={busy} type="submit">
          {busy && <Loader2 className="animate-spin" size={16} />}
          {editing ? 'Save changes' : 'Add trade'}
        </button>
      </form>
    </Sheet>
  );
}

/* ─── Price alert ─────────────────────────────────────────────────────── */
export function AlertSheet({open, onClose, onSaved, symbol, price}: {open: boolean; onClose: () => void; onSaved: (msg: string) => void; symbol: string; price?: number}) {
  const [direction, setDirection] = useState<'above' | 'below'>('above');
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (open) {
      setValue(price ? (price * 1.05).toFixed(2) : '');
      setDirection('above');
      setError('');
    }
  }, [open, price]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/api/stocks/alerts', {method: 'POST', json: {symbol, direction, price: Number(value)}});
      onSaved('Alert set');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet onClose={onClose} open={open} title={`Alert me about ${symbol}`}>
      <form className="space-y-4" onSubmit={submit}>
        <Segmented
          label="Direction"
          onChange={setDirection}
          options={[
            {value: 'above', label: 'Rises above'},
            {value: 'below', label: 'Falls below'},
          ]}
          value={direction}
        />
        <div>
          <label className={labelCls} htmlFor="al-price">
            Price ({currencyOf(symbol)}){price ? <span className="ml-1 text-slate-500">· now {money(price, {currency: currencyOf(symbol)})}</span> : null}
          </label>
          <input className={inputCls} id="al-price" inputMode="decimal" min="0" onChange={e => setValue(e.target.value)} required step="any" type="number" value={value} />
        </div>
        <p className="text-[12.5px] text-slate-500">Checked at every price update. Triggered alerts show at the top of your tracker.</p>
        {error && <p className="rounded-xl bg-[#d1344b]/10 px-3 py-2 text-[13px] text-[#b4233b]">{error}</p>}
        <button className={`${primaryBtn} w-full`} disabled={busy} type="submit">
          {busy && <Loader2 className="animate-spin" size={16} />}
          Set alert
        </button>
      </form>
    </Sheet>
  );
}
