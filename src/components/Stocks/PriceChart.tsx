/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';
import {Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts';

import {money} from '@/lib/stocks/calc';

import {DOWN, UP} from './ui';

export interface ChartPoint {
  /** ms since epoch */
  x: number;
  y: number;
  /** optional second line, e.g. money invested */
  y2?: number;
}

/**
 * Area chart of stored prices (or portfolio value). Green when the period ends above where it
 * started, red when below. `baseline` draws a dashed line, e.g. yesterday's close.
 */
export default function PriceChart({points, height = 220, baseline, intraday, label = 'Price', label2}: {points: ChartPoint[]; height?: number; baseline?: number; intraday?: boolean; label?: string; label2?: string}) {
  if (points.length < 2) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-dashed border-white/10 text-center text-[13px] text-slate-500" style={{height}}>
        <p className="max-w-[16rem] px-4">Not enough stored prices for this range yet. History builds up with every update (every 3 hours).</p>
      </div>
    );
  }
  const up = points[points.length - 1].y >= (baseline ?? points[0].y);
  const color = up ? UP : DOWN;
  const id = `g${up ? 'u' : 'd'}${height}`;
  const fmt = (x: number) =>
    new Date(x).toLocaleString('en-US', intraday ? {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'} : {month: 'short', day: 'numeric', year: 'numeric'});
  return (
    <div style={{height}} className="-mx-1">
      <ResponsiveContainer height="100%" width="100%">
        <AreaChart data={points} margin={{top: 8, right: 4, bottom: 0, left: 4}}>
          <defs>
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <XAxis dataKey="x" domain={['dataMin', 'dataMax']} hide scale="time" type="number" />
          <YAxis domain={['auto', 'auto']} hide />
          {baseline != null && <ReferenceLine ifOverflow="extendDomain" stroke="rgba(255,255,255,0.25)" strokeDasharray="3 4" y={baseline} />}
          <Tooltip
            content={({active, payload}) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as ChartPoint;
              return (
                <div className="rounded-xl border border-white/10 bg-[#0b1020]/95 px-3 py-2 text-[12px] shadow-xl">
                  <p className="text-slate-400">{fmt(p.x)}</p>
                  <p className="font-semibold tabular-nums text-white">
                    {label}: {money(p.y)}
                  </p>
                  {label2 && p.y2 != null && (
                    <p className="tabular-nums text-slate-300">
                      {label2}: {money(p.y2)}
                    </p>
                  )}
                </div>
              );
            }}
            cursor={{stroke: 'rgba(255,255,255,0.3)', strokeWidth: 1}}
          />
          {label2 && <Area dataKey="y2" fill="none" isAnimationActive={false} stroke="rgba(165,180,252,0.55)" strokeDasharray="4 4" strokeWidth={1.4} type="stepAfter" />}
          <Area dataKey="y" fill={`url(#${id})`} isAnimationActive={false} stroke={color} strokeWidth={2} type="monotone" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
