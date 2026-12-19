/* eslint-disable react-memo/require-memo, react-memo/require-usememo */
'use client';

import {Network} from 'lucide-react';
import React, {useEffect, useState} from 'react';

import {Card} from '../Vendor/ProjectOverview';

type Details = {
  bundles: string[];
  lobs: string[];
  workload: string[];
  comments: string;
  engagement?: string;
  charts: {_id: string; name: string; manager: string; reports: number}[];
};

/** Org-chart details for someone on their People page. Edited in the Org chart window; shown only once they're on a chart. */
export default function PersonOrgCard({sectionId}: {sectionId: string}) {
  const [data, setData] = useState<Details | null>(null);

  useEffect(() => {
    let alive = true;
    setData(null);
    fetch(`/api/org-charts/person?sectionId=${encodeURIComponent(sectionId)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(body => alive && setData(body?.data || null))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [sectionId]);

  if (!data || !data.charts.length) return null;
  return (
    <Card icon={Network} title="Org chart">
      <div className="flex flex-col gap-2.5 text-[12.5px] text-slate-600">
        {(data.engagement === 'full-time' || data.engagement === 'rotation') && (
          <span
            className={`w-fit rounded-full px-2 py-[1px] text-[10.5px] font-bold uppercase tracking-wide ring-1 ${data.engagement === 'rotation' ? 'bg-amber-50 text-amber-700 ring-amber-200' : 'bg-emerald-50 text-emerald-700 ring-emerald-200'}`}>
            {data.engagement === 'rotation' ? 'Rotation' : 'Full time'}
          </span>
        )}
        <p className="text-[12px] text-slate-500">
          {data.charts
            .map(c => `${c.name}${c.manager ? ` · reports to ${c.manager}` : ''}${c.reports ? ` · ${c.reports} report${c.reports === 1 ? '' : 's'}` : ''}`)
            .join('  |  ')}
        </p>
        {(data.bundles.length > 0 || data.lobs.length > 0) && (
          <div className="flex flex-wrap gap-1">
            {data.bundles.map(b => (
              <span className="rounded-md border border-teal-200 bg-teal-50 px-1.5 py-[1px] text-[11px] font-semibold text-teal-700" key={`b-${b}`}>
                {b}
              </span>
            ))}
            {data.lobs.map(l => (
              <span className="rounded-md border border-violet-200 bg-violet-50 px-1.5 py-[1px] text-[11px] font-semibold text-violet-700" key={`l-${l}`}>
                {l}
              </span>
            ))}
          </div>
        )}
        {data.workload.length > 0 && (
          <div>
            <p className="mb-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">Workload</p>
            {data.workload.map((w, i) => (
              <div className="flex gap-2 leading-snug" key={i}>
                <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-slate-400" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}
        {data.comments && <p className="italic text-slate-500">{data.comments}</p>}
        <p className="text-[11px] text-slate-400">Edit these in Org chart (tools rail).</p>
      </div>
    </Card>
  );
}
