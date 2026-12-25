/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';
import {inputCls, labelCls} from '@/components/Stocks/ui';

import {CATEGORIES, InvoiceForm, STATUSES} from './types';

/** The invoice's fields, shared by adding and editing. */
export default function InvoiceFields({value, onChange, disabled}: {value: InvoiceForm; onChange: (v: InvoiceForm) => void; disabled?: boolean}) {
  const set = (k: keyof InvoiceForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => onChange({...value, [k]: e.target.value});
  const cats = value.category && !CATEGORIES.includes(value.category) ? [value.category, ...CATEGORIES] : CATEGORIES;
  return (
    <fieldset className="grid grid-cols-2 gap-3" disabled={disabled}>
      <label className="col-span-2">
        <span className={labelCls}>Vendor</span>
        <input className={inputCls} value={value.vendorName} onChange={set('vendorName')} placeholder="Who sent it" autoComplete="off" />
      </label>
      <label>
        <span className={labelCls}>Amount</span>
        <input className={`${inputCls} tabular-nums`} value={value.amount} onChange={set('amount')} inputMode="decimal" placeholder="0.00" />
      </label>
      <label>
        <span className={labelCls}>Tax</span>
        <input className={`${inputCls} tabular-nums`} value={value.tax} onChange={set('tax')} inputMode="decimal" placeholder="0.00" />
      </label>
      <label>
        <span className={labelCls}>Invoice date</span>
        <input className={inputCls} type="date" value={value.date} onChange={set('date')} />
      </label>
      <label>
        <span className={labelCls}>Due date</span>
        <input className={inputCls} type="date" value={value.dueDate} onChange={set('dueDate')} />
      </label>
      <label>
        <span className={labelCls}>Category</span>
        <select className={inputCls} value={value.category} onChange={set('category')}>
          <option value="">None</option>
          {cats.map(c => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label>
        <span className={labelCls}>Status</span>
        <select className={inputCls} value={value.status} onChange={set('status')}>
          {STATUSES.map(s => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      <label className="col-span-2">
        <span className={labelCls}>What it’s for</span>
        <input className={inputCls} value={value.description} onChange={set('description')} placeholder="Water bill, dinner…" />
      </label>
      <details className="col-span-2 group">
        <summary className="cursor-pointer select-none text-[13px] font-medium text-indigo-600">More details</summary>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <label>
            <span className={labelCls}>Currency</span>
            <input className={`${inputCls} uppercase`} value={value.currency} onChange={set('currency')} maxLength={3} />
          </label>
          <label>
            <span className={labelCls}>GST/HST number</span>
            <input className={inputCls} value={value.gstNumber} onChange={set('gstNumber')} />
          </label>
          <label className="col-span-2">
            <span className={labelCls}>Vendor address</span>
            <textarea className={inputCls} rows={2} value={value.vendorAddress} onChange={set('vendorAddress')} />
          </label>
        </div>
      </details>
    </fieldset>
  );
}
