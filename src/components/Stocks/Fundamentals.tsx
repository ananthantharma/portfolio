/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';

import type {Currency} from '@/lib/stocks/calc';
import {money, num, pct} from '@/lib/stocks/calc';
import type {FinancialYear, PriceTarget} from '@/lib/stocks/yahoo';

import {card, tone} from './ui';

type Kind = 'x' | 'pct' | 'growth' | 'money' | 'big' | 'num' | 'days';
interface Row {
  key: string;
  label: string;
  kind: Kind;
  /** In the trading currency (otherwise the currency the company reports in) */
  trade?: boolean;
}

const GROUPS: {title: string; about: string; rows: Row[]}[] = [
  {
    title: 'Valuation',
    about: 'What you pay for each dollar of earnings, sales and assets. Lower usually means cheaper.',
    rows: [
      {key: 'marketCap', label: 'Market cap', kind: 'big', trade: true},
      {key: 'enterpriseValue', label: 'Enterprise value', kind: 'big', trade: true},
      {key: 'peTTM', label: 'P/E, last 12 months', kind: 'x'},
      {key: 'forwardPE', label: 'Forward P/E', kind: 'x'},
      {key: 'peg', label: 'PEG ratio', kind: 'x'},
      {key: 'ps', label: 'Price to sales', kind: 'x'},
      {key: 'pb', label: 'Price to book', kind: 'x'},
      {key: 'pfcf', label: 'Price to free cash flow', kind: 'x'},
      {key: 'evRevenue', label: 'EV to revenue', kind: 'x'},
      {key: 'evEbitda', label: 'EV to EBITDA', kind: 'x'},
    ],
  },
  {
    title: 'Profitability',
    about: 'How much of each sales dollar the company keeps, and what it earns on the money invested in it.',
    rows: [
      {key: 'grossMargin', label: 'Gross margin', kind: 'pct'},
      {key: 'operatingMargin', label: 'Operating margin', kind: 'pct'},
      {key: 'netMargin', label: 'Net margin', kind: 'pct'},
      {key: 'roe', label: 'Return on equity', kind: 'pct'},
      {key: 'roa', label: 'Return on assets', kind: 'pct'},
      {key: 'roi', label: 'Return on investment', kind: 'pct'},
    ],
  },
  {
    title: 'Growth',
    about: 'How fast sales and earnings per share are rising.',
    rows: [
      {key: 'revenueGrowthYoy', label: 'Revenue, year over year', kind: 'growth'},
      {key: 'revenueGrowth3Y', label: 'Revenue, 3-year average', kind: 'growth'},
      {key: 'revenueGrowth5Y', label: 'Revenue, 5-year average', kind: 'growth'},
      {key: 'epsGrowthYoy', label: 'EPS, year over year', kind: 'growth'},
      {key: 'epsGrowth3Y', label: 'EPS, 3-year average', kind: 'growth'},
      {key: 'epsGrowth5Y', label: 'EPS, 5-year average', kind: 'growth'},
    ],
  },
  {
    title: 'Financial health',
    about: 'Whether the company can pay its bills and carry its debt. A current ratio above 1 covers a year of bills.',
    rows: [
      {key: 'currentRatio', label: 'Current ratio', kind: 'num'},
      {key: 'quickRatio', label: 'Quick ratio', kind: 'num'},
      {key: 'debtToEquity', label: 'Debt to equity', kind: 'num'},
      {key: 'interestCoverage', label: 'Interest coverage', kind: 'x'},
      {key: 'totalCash', label: 'Cash', kind: 'big'},
      {key: 'totalDebt', label: 'Total debt', kind: 'big'},
      {key: 'freeCashFlow', label: 'Free cash flow, 12 months', kind: 'big'},
      {key: 'operatingCashFlow', label: 'Operating cash flow, 12 months', kind: 'big'},
    ],
  },
  {
    title: 'Per share',
    about: 'Company figures divided by the number of shares.',
    rows: [
      {key: 'eps', label: 'Earnings (EPS), 12 months', kind: 'money'},
      {key: 'forwardEps', label: 'Forward EPS', kind: 'money'},
      {key: 'revenuePerShare', label: 'Revenue', kind: 'money'},
      {key: 'bookValuePerShare', label: 'Book value', kind: 'money'},
      {key: 'cashPerShare', label: 'Cash', kind: 'money'},
      {key: 'fcfPerShare', label: 'Free cash flow', kind: 'money'},
    ],
  },
  {
    title: 'Dividends',
    about: 'Cash paid out to shareholders.',
    rows: [
      {key: 'dividendYield', label: 'Yield', kind: 'pct'},
      {key: 'dividendPerShare', label: 'Per share, yearly', kind: 'money', trade: true},
      {key: 'payoutRatio', label: 'Payout ratio', kind: 'pct'},
      {key: 'dividendGrowth5Y', label: 'Growth, 5-year average', kind: 'growth'},
      {key: 'fiveYearAvgYield', label: '5-year average yield', kind: 'pct'},
    ],
  },
  {
    title: 'Ownership and risk',
    about: 'Who holds the shares, and how much the price moves compared with the market (beta 1 = same as the market).',
    rows: [
      {key: 'beta', label: 'Beta', kind: 'num'},
      {key: 'institutions', label: 'Held by institutions', kind: 'pct'},
      {key: 'insiders', label: 'Held by insiders', kind: 'pct'},
      {key: 'shortFloat', label: 'Shorted, % of float', kind: 'pct'},
      {key: 'shortRatio', label: 'Days to cover shorts', kind: 'days'},
    ],
  },
];

const known = (c: string): c is Currency => c === 'USD' || c === 'CAD';
function amount(v: number, currency: string, compact: boolean) {
  return known(currency) ? money(v, {currency, compact}) : `${num(v, 2)} ${currency}`;
}

function format(v: number, row: Row, tradeCur: Currency, fundCur: string) {
  const cur = row.trade ? tradeCur : fundCur;
  switch (row.kind) {
    case 'x':
      return `${num(v, 1)}×`;
    case 'pct':
      return pct(v, false);
    case 'growth':
      return pct(v);
    case 'money':
      return amount(v, cur, false);
    case 'big':
      return amount(v, cur, true);
    case 'days':
      return `${num(v, 1)} days`;
    default:
      return num(v, 2);
  }
}

const RATING: Record<string, string> = {strong_buy: 'Strong buy', buy: 'Buy', hold: 'Hold', underperform: 'Underperform', sell: 'Sell', strong_sell: 'Strong sell'};

export function Fundamentals({
  fund,
  financials,
  target,
  price,
  currency,
  fundCurrency,
}: {
  fund: Record<string, number>;
  financials: FinancialYear[];
  target: PriceTarget | null;
  price: number | null;
  currency: Currency;
  fundCurrency: string;
}) {
  const groups = GROUPS.map(g => ({...g, rows: g.rows.filter(r => typeof fund[r.key] === 'number' && Number.isFinite(fund[r.key]))})).filter(g => g.rows.length);
  const hasTarget = !!target?.mean && !!price;
  if (!groups.length && !financials.length && !hasTarget) {
    return (
      <section className={`${card} p-5`}>
        <h2 className="text-[16px] font-semibold text-slate-900">Fundamentals</h2>
        <p className="mt-2 text-[13.5px] text-slate-500">No fundamentals yet. They’re fetched once a day, so check back after the next update.</p>
      </section>
    );
  }
  return (
    <section className={`${card} p-5 sm:p-6`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[16px] font-semibold text-slate-900">Fundamentals</h2>
        {fundCurrency !== currency && <p className="text-[12px] text-slate-500">Company figures are reported in {fundCurrency}</p>}
      </div>

      {hasTarget && <Target currency={currency} price={price!} target={target!} />}

      <div className="mt-5 grid grid-cols-1 gap-x-8 gap-y-6 md:grid-cols-2">
        {groups.map(g => (
          <div key={g.title} className="min-w-0">
            <h3 className="text-[14px] font-semibold text-slate-900">{g.title}</h3>
            <p className="mt-0.5 text-[12.5px] leading-snug text-slate-500">{g.about}</p>
            <dl className="mt-2 divide-y divide-slate-100">
              {g.rows.map(r => {
                const v = fund[r.key];
                return (
                  <div key={r.key} className="flex items-baseline justify-between gap-4 py-2 text-[13.5px]">
                    <dt className="text-slate-500">{r.label}</dt>
                    <dd className={`shrink-0 font-medium tabular-nums ${r.kind === 'growth' ? tone(v) : 'text-slate-800'}`}>{format(v, r, currency, fundCurrency)}</dd>
                  </div>
                );
              })}
            </dl>
          </div>
        ))}
      </div>

      {financials.length > 0 && <Financials currency={fundCurrency} years={financials} />}
    </section>
  );
}

function Target({target, price, currency}: {target: PriceTarget; price: number; currency: Currency}) {
  const mean = target.mean!;
  const low = Math.min(target.low ?? mean, price, mean);
  const high = Math.max(target.high ?? mean, price, mean);
  const at = (v: number) => `${((v - low) / (high - low || 1)) * 100}%`;
  const upside = ((mean - price) / price) * 100;
  return (
    <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-900/[0.02] p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-[13px] text-slate-500">
          Analyst price target{target.analysts ? `, ${target.analysts} analysts` : ''}
          {target.rating ? `: ${RATING[target.rating] ?? target.rating}` : ''}
        </p>
        <p className="text-[15px] font-semibold tabular-nums text-slate-900">
          {money(mean, {currency})} <span className={`text-[13px] font-medium ${tone(upside)}`}>{pct(upside)} from now</span>
        </p>
      </div>
      <div className="relative mt-4 h-1.5 rounded-full bg-slate-900/[0.08]">
        <span aria-hidden className="absolute top-1/2 h-3.5 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-indigo-500" style={{left: at(mean)}} title="Average target" />
        <span aria-hidden className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-slate-900 shadow" style={{left: at(price)}} title="Price now" />
      </div>
      <div className="mt-2 flex justify-between text-[12px] tabular-nums text-slate-500">
        <span>Low {money(target.low ?? low, {currency})}</span>
        <span>High {money(target.high ?? high, {currency})}</span>
      </div>
      <p className="mt-1.5 text-[12px] text-slate-500">
        <span className="mr-1 inline-block h-2 w-2 rounded-full bg-slate-900 align-middle" /> Price now
        <span className="ml-4 mr-1 inline-block h-2.5 w-1 rounded-full bg-indigo-500 align-middle" /> Average target
      </p>
    </div>
  );
}

const LINES: {key: keyof FinancialYear; label: string}[] = [
  {key: 'revenue', label: 'Revenue'},
  {key: 'grossProfit', label: 'Gross profit'},
  {key: 'operatingIncome', label: 'Operating income'},
  {key: 'netIncome', label: 'Net income'},
  {key: 'ebitda', label: 'EBITDA'},
  {key: 'operatingCashFlow', label: 'Operating cash flow'},
  {key: 'freeCashFlow', label: 'Free cash flow'},
  {key: 'cash', label: 'Cash'},
  {key: 'totalDebt', label: 'Total debt'},
  {key: 'equity', label: 'Shareholders’ equity'},
];

function Financials({years, currency}: {years: FinancialYear[]; currency: string}) {
  const cols = years.slice(-4);
  const lines = LINES.filter(l => cols.some(y => typeof y[l.key] === 'number'));
  const margin = (y: FinancialYear) => (y.revenue && y.netIncome != null ? (y.netIncome / y.revenue) * 100 : null);
  const growth = (y: FinancialYear) => {
    const prev = cols[cols.indexOf(y) - 1]?.revenue;
    return prev && y.revenue ? ((y.revenue - prev) / Math.abs(prev)) * 100 : null;
  };
  // Newest first, so phones see the latest year without scrolling
  const shown = [...cols].reverse();
  return (
    <div className="mt-7">
      <h3 className="text-[14px] font-semibold text-slate-900">Yearly financials</h3>
      <p className="mt-0.5 text-[12.5px] text-slate-500">Fiscal years, newest first.</p>
      <div className="-mx-5 mt-2 overflow-x-auto px-5 sm:-mx-6 sm:px-6">
        <table className="w-full min-w-[420px] text-[13px] tabular-nums">
          <thead>
            <tr className="text-slate-500">
              <th className="py-2 pr-3 text-left font-medium" scope="col">
                <span className="sr-only">Line</span>
              </th>
              {shown.map(y => (
                <th key={y.year} className="py-2 pl-3 text-right font-medium" scope="col">
                  {y.year}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lines.map(l => (
              <tr key={l.key}>
                <th className="py-2 pr-3 text-left font-normal text-slate-500" scope="row">
                  {l.label}
                </th>
                {shown.map(y => {
                  const v = y[l.key];
                  return (
                    <td key={y.year} className="py-2 pl-3 text-right text-slate-800">
                      {typeof v === 'number' ? amount(v, currency, true) : '—'}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr>
              <th className="py-2 pr-3 text-left font-normal text-slate-500" scope="row">
                Revenue growth
              </th>
              {shown.map(y => {
                const g = growth(y);
                return (
                  <td key={y.year} className={`py-2 pl-3 text-right ${g == null ? 'text-slate-500' : tone(g)}`}>
                    {g == null ? '—' : pct(g)}
                  </td>
                );
              })}
            </tr>
            <tr>
              <th className="py-2 pr-3 text-left font-normal text-slate-500" scope="row">
                Net margin
              </th>
              {shown.map(y => {
                const m = margin(y);
                return (
                  <td key={y.year} className="py-2 pl-3 text-right text-slate-800">
                    {m == null ? '—' : pct(m, false)}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
