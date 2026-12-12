/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';
import type {FhRecommendation} from '@/lib/stocks/finnhub';

export const REC_PARTS = [
  {k: 'strongBuy', label: 'Strong buy', short: 'Str. buy', color: '#0a8754'},
  {k: 'buy', label: 'Buy', short: 'Buy', color: '#6cc79c'},
  {k: 'hold', label: 'Hold', short: 'Hold', color: '#cbd5e1'},
  {k: 'sell', label: 'Sell', short: 'Sell', color: '#f08a99'},
  {k: 'strongSell', label: 'Strong sell', short: 'Str. sell', color: '#d1344b'},
] as const;

export const ratingTotal = (rec: FhRecommendation) => REC_PARTS.reduce((s, p) => s + (rec[p.k] || 0), 0);

/** Each category's share of analysts, in whole percents that add up to 100 */
export function ratingShares(rec: FhRecommendation): number[] {
  const total = ratingTotal(rec);
  if (!total) return REC_PARTS.map(() => 0);
  const exact = REC_PARTS.map(p => ((rec[p.k] || 0) / total) * 100);
  const out = exact.map(Math.floor);
  const order = exact.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
  for (let left = 100 - out.reduce((s, v) => s + v, 0), j = 0; left > 0; left--, j++) out[order[j][1]]++;
  return out;
}

/** Share of analysts saying buy or strong buy, 0-100 */
export const buyShare = (rec: FhRecommendation | null) => {
  if (!rec) return null;
  const total = ratingTotal(rec);
  return total ? ((rec.strongBuy + rec.buy) / total) * 100 : null;
};

/** Overall view: the average rating, from strong sell (1) to strong buy (5) */
export function consensus(rec: FhRecommendation) {
  const total = ratingTotal(rec);
  if (!total) return null;
  const score = (5 * rec.strongBuy + 4 * rec.buy + 3 * rec.hold + 2 * rec.sell + rec.strongSell) / total;
  const label = score >= 4.5 ? 'Strong buy' : score >= 3.5 ? 'Buy' : score >= 2.5 ? 'Hold' : score >= 1.5 ? 'Sell' : 'Strong sell';
  const color = score >= 3.5 ? 'text-[#0a8754]' : score >= 2.5 ? 'text-slate-600' : 'text-[#d1344b]';
  return {label, color, total};
}

export function RatingBar({rec, thin}: {rec: FhRecommendation; thin?: boolean}) {
  const total = ratingTotal(rec) || 1;
  return (
    <div className={`flex flex-1 gap-px overflow-hidden rounded-full bg-slate-100 ${thin ? 'h-1.5' : 'h-2.5'}`}>
      {REC_PARTS.map(p => (rec[p.k] ? <span key={p.k} style={{width: `${(rec[p.k] / total) * 100}%`, background: p.color}} /> : null))}
    </div>
  );
}

/** Bar plus the percentage in each category; `counts` adds the number of analysts under each */
export function RatingMix({rec, counts, compact}: {rec: FhRecommendation; counts?: boolean; compact?: boolean}) {
  const shares = ratingShares(rec);
  return (
    <div>
      <RatingBar rec={rec} thin={compact} />
      <ul className={`grid grid-cols-5 text-center ${compact ? 'mt-1.5 gap-1' : 'mt-3 gap-1.5'}`}>
        {REC_PARTS.map((p, i) =>
          compact ? (
            <li key={p.k} className="min-w-0">
              <p className={`text-[12.5px] font-semibold tabular-nums ${shares[i] ? 'text-slate-900' : 'text-slate-400'}`}>{shares[i]}%</p>
              <p className="flex items-center justify-center gap-1 truncate text-[10.5px] leading-tight text-slate-500">
                <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full" style={{background: p.color}} />
                {p.short}
              </p>
            </li>
          ) : (
            <li key={p.k} className="min-w-0 border-t-2 pt-1.5" style={{borderColor: p.color}}>
              <p className={`text-[15px] font-semibold tabular-nums ${shares[i] ? 'text-slate-900' : 'text-slate-400'}`}>{shares[i]}%</p>
              <p className="text-[11.5px] leading-tight text-slate-500">{p.label}</p>
              {counts && <p className="mt-0.5 text-[11px] tabular-nums text-slate-400">{rec[p.k]} analysts</p>}
            </li>
          ),
        )}
      </ul>
    </div>
  );
}
