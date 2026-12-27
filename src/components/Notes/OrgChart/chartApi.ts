import {reloadStaffList} from '../../Tasks/TaskExtras';
import {CHARTS_CHANGED} from './people';
import type {OrgChartDoc, OrgPerson, StaffOption} from './types';

/** What the server keeps; the rest would be cut off without a word. */
export const MOST = {bullet: 300, chip: 80, comments: 4000, name: 120, people: 300};

/** The AI's errors start with codes and a web address; what matters comes after them. */
const plainly = (text: string) => text.replace(/^\[[^\]]*\]:?\s*(Error fetching from \S+:?\s*)?(\[\d{3}[^\]]*\]\s*)?/, '').slice(0, 300);

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {...init, headers: {'Content-Type': 'application/json', ...init?.headers}});
  const body = (await res.json().catch(() => ({}))) as {data?: T; error?: string; success?: boolean};
  if (!res.ok || body.success === false) throw new Error(plainly(body.error || '') || `That didn’t work (${res.status}). Try again.`);
  return body.data as T;
}
const tell = () => window.dispatchEvent(new Event(CHARTS_CHANGED));
export const words = (cause: unknown) => (cause instanceof TypeError ? 'You seem to be offline. Try again.' : cause instanceof Error ? cause.message : 'Something went wrong. Try again.');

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

export interface Everything {
  charts: OrgChartDoc[];
  /** Everyone in your People notebooks */
  staff: StaffOption[];
}
export const chartApi = {
  /** A new version of a chart, made from pasted text. Nothing is saved. */
  draft: ({isFresh, people, signal, text}: {isFresh: boolean; people: OrgPerson[]; signal: AbortSignal; text: string}) =>
    call<{model?: string; people: OrgPerson[]; summary: string}>('/api/gemini/org-chart', {body: JSON.stringify({text, replace: isFresh, people: people.map(wire)}), method: 'POST', signal}),
  async load() {
    // Asking for the staff list first adds anyone new in a People notebook to it
    await fetch('/api/staff').catch(() => undefined);
    return call<Everything>('/api/org-charts');
  },
  /** Gives someone a page in your People notebook. */
  async makePage(person: {name: string; role: string}) {
    const made = await call<StaffOption>('/api/org-charts/page', {body: JSON.stringify(person), method: 'POST'});
    void reloadStaffList();
    return made;
  },
  async remove(id: string) {
    await call<unknown>(`/api/org-charts/${id}`, {method: 'DELETE'});
    tell();
  },
  async save({_id, name, people}: OrgChartDoc) {
    const body = JSON.stringify({name, people: people.map(wire)});
    const saved = await call<OrgChartDoc>(_id ? `/api/org-charts/${_id}` : '/api/org-charts', {body, method: _id ? 'PUT' : 'POST'});
    // Roles changed here show in "Assigned to" and on people's pages
    void reloadStaffList();
    tell();
    return saved;
  },
};
