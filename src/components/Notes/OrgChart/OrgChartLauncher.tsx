/* eslint-disable react-memo/require-memo, react-memo/require-usememo */
'use client';

import {Loader2, X} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';

import {reloadStaffList} from '../../Tasks/TaskExtras';
import OrgChartWindow, {OrgChartBackend} from './OrgChartWindow';
import {OrgChartDoc, OrgPerson, StaffOption} from './types';

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {...init, headers: {'Content-Type': 'application/json', ...(init?.headers || {})}});
  const body = (await res.json().catch(() => ({}))) as {success?: boolean; data?: T; error?: string};
  if (!res.ok || body.success === false) throw new Error(body.error || `Request failed (${res.status})`);
  return body.data as T;
}

/** What goes over the wire for a person (page links are looked up again on the server) */
const wire = (p: OrgPerson) => ({
  id: p.id,
  name: p.name,
  role: p.role,
  managerId: p.managerId,
  bundles: p.bundles,
  lobs: p.lobs,
  workload: p.workload.map(w => w.trim()).filter(Boolean),
  comments: p.comments,
  placeholder: !!p.placeholder,
  engagement: p.engagement || '',
  staffId: p.placeholder ? null : p.staffId || null,
});

/** Loads your charts and People-notebook staff, then opens the org-chart window. */
export default function OrgChartLauncher({onClose, onOpenSection}: {onClose: () => void; onOpenSection: (sectionId: string, notebookId?: string) => void}) {
  const [data, setData] = useState<{charts: OrgChartDoc[]; staff: StaffOption[]} | null>(null);
  const [error, setError] = useState('');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    let alive = true;
    // Loading the staff list first adds anyone new in a People notebook to it
    fetch('/api/staff')
      .catch(() => undefined)
      .then(() => call<{charts: OrgChartDoc[]; staff: StaffOption[]}>('/api/org-charts'))
      .then(d => alive && setData(d))
      .catch(e => alive && setError(e instanceof Error ? e.message : 'Could not load your org charts'));
    return () => {
      alive = false;
    };
  }, []);

  const backend: OrgChartBackend = {
    async build({text, replace, chart}) {
      return call<{people: OrgPerson[]; summary: string}>('/api/gemini/org-chart', {
        method: 'POST',
        body: JSON.stringify({text, replace, people: chart.people.map(wire)}),
      });
    },
    async save(chart) {
      const payload = JSON.stringify({name: chart.name, people: chart.people.map(wire)});
      const saved = chart._id
        ? await call<OrgChartDoc>(`/api/org-charts/${chart._id}`, {method: 'PUT', body: payload})
        : await call<OrgChartDoc>('/api/org-charts', {method: 'POST', body: payload});
      // Roles changed here show in "Assigned to" and on people's pages
      void reloadStaffList();
      return saved;
    },
    async remove(chart) {
      if (chart._id) await call(`/api/org-charts/${chart._id}`, {method: 'DELETE'});
    },
    async staff() {
      return data?.staff || [];
    },
    async createPage({name, role}) {
      const s = await call<StaffOption>('/api/org-charts/page', {method: 'POST', body: JSON.stringify({name, role})});
      void reloadStaffList();
      return s;
    },
    openPage(person) {
      if (!person.sectionId) return;
      onOpenSection(person.sectionId, person.categoryId || undefined);
    },
  };

  if (data) return <OrgChartWindow backend={backend} initialCharts={data.charts} onClose={onClose} />;
  if (!mounted) return null;
  return createPortal(
    <div aria-label="Org chart" className="fixed inset-0 z-[240] flex items-center justify-center bg-[#f7f6f2]" role="dialog">
      {error ? (
        <div className="max-w-sm rounded-2xl border border-rose-200 bg-white p-5 text-center shadow-sm">
          <p className="text-[13.5px] font-semibold text-slate-700">Couldn’t open your org charts</p>
          <p className="mt-1 text-[12.5px] text-slate-500">{error}</p>
          <button className="mt-4 rounded-xl bg-slate-800 px-4 py-2 text-[12px] font-bold text-white" onClick={onClose} type="button">
            Close
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-3 text-[13px] text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-teal-600" /> Loading your org charts…
          <button aria-label="Close" className="ml-2 rounded-lg p-1 text-slate-400 hover:bg-slate-100" onClick={onClose} type="button">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}
