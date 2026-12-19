export type OrgPerson = {
  id: string;
  name: string;
  role: string;
  managerId: string | null;
  bundles: string[];
  lobs: string[];
  comments: string;
  /** Bullet points describing what they're working on */
  workload: string[];
  /** An empty box holding a spot (an open role, a future hire); never linked to a page */
  placeholder?: boolean;
  /** How they're on the team */
  engagement?: Engagement;
  /** Link to their staff entry / People-notebook page, if they have one */
  staffId?: string | null;
  sectionId?: string | null;
  categoryId?: string | null;
};

export type Engagement = '' | 'full-time' | 'rotation';
export const ENGAGEMENTS: {value: Exclude<Engagement, ''>; label: string}[] = [
  {value: 'full-time', label: 'Full time'},
  {value: 'rotation', label: 'Rotation'},
];
export const engagementLabel = (e?: Engagement) => ENGAGEMENTS.find(x => x.value === e)?.label || '';

export type OrgChartDoc = {
  _id?: string;
  name: string;
  people: OrgPerson[];
  updatedAt?: string;
};

/** Someone from a People notebook (or the staff list) who can be put on a chart */
export type StaffOption = {
  _id: string;
  name: string;
  role?: string;
  sectionId: string | null;
  categoryId: string | null;
  notebook?: string;
};

export type OrgChange = {id: string; name: string; kind: 'added' | 'removed' | 'changed'; detail: string};

export const newId = () => Math.random().toString(36).slice(2, 10);

const list = (a: string[]) => a.join(', ') || 'none';
const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** What changed between two versions of a chart, person by person, in plain words. */
export function diffPeople(before: OrgPerson[], after: OrgPerson[]): OrgChange[] {
  const old = new Map(before.map(p => [p.id, p]));
  const now = new Map(after.map(p => [p.id, p]));
  const nameOf = (id: string | null, map: Map<string, OrgPerson>) => (id ? map.get(id)?.name || 'someone' : 'nobody (top)');
  const changes: OrgChange[] = [];
  for (const p of after) {
    const o = old.get(p.id);
    if (!o) {
      changes.push({id: p.id, name: p.name, kind: 'added', detail: `${p.placeholder ? 'Placeholder' : p.role || 'New'}, reports to ${nameOf(p.managerId, now)}`});
      continue;
    }
    const parts: string[] = [];
    if (o.name !== p.name) parts.push(`renamed from ${o.name}`);
    if (o.role !== p.role) parts.push(`role: ${o.role || '—'} → ${p.role || '—'}`);
    if (o.managerId !== p.managerId) parts.push(`now reports to ${nameOf(p.managerId, now)}`);
    if ((o.engagement || '') !== (p.engagement || '')) parts.push(engagementLabel(p.engagement) || 'type cleared');
    if (!!o.placeholder !== !!p.placeholder) parts.push(p.placeholder ? 'now a placeholder' : 'placeholder filled');
    if (!sameList(o.bundles, p.bundles)) parts.push(`bundles: ${list(p.bundles)}`);
    if (!sameList(o.lobs, p.lobs)) parts.push(`LOBs: ${list(p.lobs)}`);
    if (!sameList(o.workload, p.workload)) parts.push('workload updated');
    if (o.comments !== p.comments) parts.push('comment updated');
    if (parts.length) changes.push({id: p.id, name: p.name, kind: 'changed', detail: parts.join(' · ')});
  }
  for (const o of before) if (!now.has(o.id)) changes.push({id: o.id, name: o.name, kind: 'removed', detail: o.role});
  return changes;
}

/** True if `id` is `ancestor` or sits somewhere under them. */
export function isUnder(people: OrgPerson[], id: string, ancestor: string): boolean {
  const byId = new Map(people.map(p => [p.id, p]));
  let cur: string | null = id;
  const seen = new Set<string>();
  while (cur && !seen.has(cur)) {
    if (cur === ancestor) return true;
    seen.add(cur);
    cur = byId.get(cur)?.managerId ?? null;
  }
  return false;
}
