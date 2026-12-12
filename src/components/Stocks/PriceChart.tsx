/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';
import {Area, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts';

import type {Currency} from '@/lib/stocks/calc';
import {money} from '@/lib/stocks/calc';

import {DOWN, UP} from './ui';

export interface ChartPoint {
  /** ms since epoch */
  x: number;
  y: number;
  /** optional second line, e.g. money invested */
  y2?: number;
  /** optional trend lines, e.g. 50- and 200-day averages */
  m1?: number;
  m2?: number;
}

export interface TrendLine {
  key: 'm1' | 'm2';
  label: string;
  color: string;
}

/**
 * Area chart of stored prices (or portfolio value). Green when the period ends above where it
 * started, red when below. `baseline` draws a dashed line, e.g. yesterday's close. `axes` adds
 * date and price labels (desktop); `lines` overlays trend lines such as moving averages.
 */
export default function PriceChart({
  points,
  height = 220,
  baseline,
  intraday,
  label = 'Price',
  label2,
  lines = [],
  axes,
  currency,
  compact,
}: {
  points: ChartPoint[];
  height?: number;
  baseline?: number;
  intraday?: boolean;
  label?: string;
  label2?: string;
  lines?: TrendLine[];
  axes?: boolean;
  currency?: Currency;
  /** Small card charts: no empty-state text */
  compact?: boolean;
}) {
  if (points.length < 2) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-dashed border-slate-200 text-center text-[13px] text-slate-500" style={{height}}>
        {!compact && <p className="max-w-[16rem] px-4">Not enough stored prices for this range yet. History fills in with each update.</p>}
      </div>
    );
  }
  const up = points[points.length - 1].y >= (baseline ?? points[0].y);
  const color = up ? UP : DOWN;
  const id = `g${up ? 'u' : 'd'}${height}`;
  const spanDays = (points[points.length - 1].x - points[0].x) / 864e5;
  const fmt = (x: number) =>
    new Date(x).toLocaleString('en-US', intraday ? {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'} : {month: 'short', day: 'numeric', year: 'numeric'});
  const tick = (x: number) =>
    new Date(x).toLocaleDateString('en-US', intraday && spanDays < 2 ? {hour: 'numeric'} : spanDays > 400 ? {month: 'short', year: '2-digit'} : {month: 'short', day: 'numeric'});
  const cur = (n: number) => money(n, {currency});
  // Axis labels: whole dollars from $100 up, short form from a million
  const axisMoney = (v: number) =>
    Math.abs(v) >= 1e6 ? money(v, {currency, compact: true}) : Math.abs(v) >= 100 ? `${currency === 'CAD' ? 'C$' : '$'}${Math.round(v).toLocaleString('en-US')}` : money(v, {currency});
  return (
    <div style={{height}} className={axes ? '' : '-mx-1'}>
      <ResponsiveContainer height="100%" width="100%">
        <ComposedChart data={points} margin={{top: 8, right: axes ? 0 : 4, bottom: 0, left: axes ? 0 : 4}}>
          <defs>
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.18} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <XAxis
            axisLine={false}
            dataKey="x"
            domain={['dataMin', 'dataMax']}
            hide={!axes}
            minTickGap={48}
            scale="time"
            tick={{fill: '#64748b', fontSize: 11}}
            tickFormatter={tick}
            tickLine={false}
            type="number"
          />
          <YAxis
            axisLine={false}
            domain={['auto', 'auto']}
            hide={!axes}
            orientation="right"
            tick={{fill: '#64748b', fontSize: 11}}
            tickFormatter={axisMoney}
            tickLine={false}
            width={64}
          />
          {baseline != null && <ReferenceLine ifOverflow="extendDomain" stroke="rgba(15,23,42,0.28)" strokeDasharray="3 4" y={baseline} />}
          <Tooltip
            content={({active, payload}) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as ChartPoint;
              return (
                <div className="rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-[12px] shadow-lg">
                  <p className="text-slate-500">{fmt(p.x)}</p>
                  <p className="font-semibold tabular-nums text-slate-900">
                    {label}: {cur(p.y)}
                  </p>
                  {label2 && p.y2 != null && (
                    <p className="tabular-nums text-slate-600">
                      {label2}: {cur(p.y2)}
                    </p>
                  )}
                  {lines.map(l =>
                    p[l.key] != null ? (
                      <p key={l.key} className="tabular-nums" style={{color: l.color}}>
                        {l.label}: {cur(p[l.key]!)}
                      </p>
                    ) : null,
                  )}
                </div>
              );
            }}
            cursor={{stroke: 'rgba(15,23,42,0.22)', strokeWidth: 1}}
          />
          {label2 && <Area dataKey="y2" fill="none" isAnimationActive={false} stroke="rgba(79,70,229,0.6)" strokeDasharray="4 4" strokeWidth={1.4} type="stepAfter" />}
          <Area dataKey="y" fill={`url(#${id})`} isAnimationActive={false} stroke={color} strokeWidth={compact ? 1.6 : 2} type="monotone" />
          {lines.map(l => (
            <Line key={l.key} connectNulls dataKey={l.key} dot={false} isAnimationActive={false} stroke={l.color} strokeWidth={1.5} type="monotone" />
          ))}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
