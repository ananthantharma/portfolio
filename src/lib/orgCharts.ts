import mongoose from 'mongoose';

import NoteCategory from '@/models/NoteCategory';
import NoteSection from '@/models/NoteSection';
import {IOrgChart, IOrgChartPerson} from '@/models/OrgChart';
import Staff from '@/models/Staff';
import VendorProfile from '@/models/VendorProfile';

/** Shapes shared with the client (see components/Notes/OrgChart/types.ts) */
export type ClientPerson = {
  id: string;
  name: string;
  role: string;
  managerId: string | null;
  bundles: string[];
  lobs: string[];
  workload: string[];
  comments: string;
  placeholder: boolean;
  engagement: Engagement;
  staffId: string | null;
  sectionId: string | null;
  categoryId: string | null;
};

export type Engagement = '' | 'full-time' | 'rotation';
export const toEngagement = (v: unknown): Engagement => (v === 'full-time' || v === 'rotation' ? v : '');

export type ClientStaff = {_id: string; name: string; role: string; sectionId: string | null; categoryId: string | null; notebook?: string};

type StaffRow = {
  _id: mongoose.Types.ObjectId;
  name: string;
  role?: string;
  sectionId?: mongoose.Types.ObjectId | null;
  org?: {bundles?: string[]; lobs?: string[]; workload?: string[]; comments?: string; engagement?: string; updatedAt?: Date | null};
};

export type PeopleIndex = {staff: ClientStaff[]; rows: Map<string, StaffRow & {categoryId: string | null}>};

const MAX_PEOPLE = 300;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const strList = (v: unknown, maxItems: number, maxLen: number) => {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const item of v) {
    const s = str(item, maxLen);
    if (s && !out.some(x => x.toLowerCase() === s.toLowerCase())) out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
};

/** Your staff entries with their People page and notebook (plain finds + JS joins; no aggregate on the hosted DB). */
export async function loadPeopleIndex(userEmail: string): Promise<PeopleIndex> {
  const rows = (await Staff.find({userEmail}).select('name role sectionId org').lean()) as unknown as StaffRow[];
  const sectionIds = rows.map(r => r.sectionId).filter(Boolean);
  const sections = sectionIds.length ? await NoteSection.find({userEmail, _id: {$in: sectionIds}}).select('categoryId').lean() : [];
  const catOf = new Map(sections.map(s => [String(s._id), s.categoryId ? String(s.categoryId) : null]));
  const notebooks = await NoteCategory.find({userEmail, kind: 'people'}).select('name').lean();
  const notebookName = new Map(notebooks.map(n => [String(n._id), String(n.name)]));

  const map = new Map<string, StaffRow & {categoryId: string | null}>();
  const staff: ClientStaff[] = [];
  for (const r of rows) {
    const sectionId = r.sectionId && catOf.has(String(r.sectionId)) ? String(r.sectionId) : null;
    const categoryId = sectionId ? catOf.get(sectionId) || null : null;
    map.set(String(r._id), {...r, categoryId});
    // Only people with a page in a People notebook can be picked for a chart
    if (sectionId && categoryId && notebookName.has(categoryId)) {
      staff.push({_id: String(r._id), name: r.name, role: r.role || '', sectionId, categoryId, notebook: notebookName.get(categoryId)});
    }
  }
  staff.sort((a, b) => a.name.localeCompare(b.name, 'en', {sensitivity: 'base'}));
  return {staff, rows: map};
}

/**
 * Validate people from the client or from Gemini: unique ids, known staff links only,
 * managers that exist, and no one reporting (directly or not) to themselves.
 */
export function cleanPeople(raw: unknown, index: PeopleIndex): IOrgChartPerson[] {
  if (!Array.isArray(raw)) return [];
  const people: IOrgChartPerson[] = [];
  const ids = new Set<string>();
  const linked = new Set<string>();
  for (const item of raw.slice(0, MAX_PEOPLE)) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    let id = str(p.id, 40) || new mongoose.Types.ObjectId().toString();
    while (ids.has(id)) id = `${id}-${Math.random().toString(36).slice(2, 5)}`;
    ids.add(id);
    const staffKey = str(p.staffId, 40);
    // One box per staff entry: a second link to the same person is dropped. Placeholders are never linked.
    const placeholder = p.placeholder === true && !staffKey;
    const staffId = !placeholder && staffKey && index.rows.has(staffKey) && !linked.has(staffKey) ? staffKey : null;
    if (staffId) linked.add(staffId);
    const name = str(p.name, 120) || (staffId ? index.rows.get(staffId)!.name : '') || (placeholder ? 'Open role' : 'Unnamed');
    people.push({
      id,
      name,
      role: str(p.role, 120),
      managerId: str(p.managerId, 40) || null,
      bundles: strList(p.bundles, 30, 80),
      lobs: strList(p.lobs, 30, 80),
      workload: strList(p.workload, 40, 300),
      comments: str(p.comments, 4000),
      placeholder,
      engagement: toEngagement(p.engagement),
      staffId: staffId ? new mongoose.Types.ObjectId(staffId) : null,
    });
  }
  const byId = new Map(people.map(p => [p.id, p]));
  for (const p of people) if (p.managerId && (!byId.has(p.managerId) || p.managerId === p.id)) p.managerId = null;
  // Break cycles: walk up from each person; if we come back round, cut the link
  for (const p of people) {
    const seen = new Set<string>([p.id]);
    let cur = p.managerId ? byId.get(p.managerId) : undefined;
    while (cur) {
      if (seen.has(cur.id)) {
        p.managerId = null;
        break;
      }
      seen.add(cur.id);
      cur = cur.managerId ? byId.get(cur.managerId) : undefined;
    }
  }
  return people;
}

/** A chart as the client sees it: linked people show the details kept on their staff entry. */
export function chartToClient(chart: Pick<IOrgChart, '_id' | 'name' | 'people' | 'updatedAt'>, index: PeopleIndex) {
  const people: ClientPerson[] = (chart.people || []).map(p => {
    const row = p.staffId ? index.rows.get(String(p.staffId)) : undefined;
    const base: ClientPerson = {
      id: p.id,
      name: p.name,
      role: p.role || '',
      managerId: p.managerId || null,
      bundles: p.bundles || [],
      lobs: p.lobs || [],
      workload: p.workload || [],
      comments: p.comments || '',
      placeholder: !!p.placeholder,
      engagement: toEngagement(p.engagement),
      staffId: null,
      sectionId: null,
      categoryId: null,
    };
    if (!row) return base;
    const org = row.org?.updatedAt ? row.org : null;
    return {
      ...base,
      name: row.name,
      role: row.role || base.role,
      bundles: org ? org.bundles || [] : base.bundles,
      lobs: org ? org.lobs || [] : base.lobs,
      workload: org ? org.workload || [] : base.workload,
      comments: org ? org.comments || '' : base.comments,
      engagement: org ? toEngagement(org.engagement) : base.engagement,
      placeholder: false,
      staffId: String(row._id),
      sectionId: row.sectionId && row.categoryId ? String(row.sectionId) : null,
      categoryId: row.categoryId,
    };
  });
  return {_id: String(chart._id), name: chart.name, people, updatedAt: chart.updatedAt ? new Date(chart.updatedAt).toISOString() : undefined};
}

/**
 * Save linked people's details on their staff entry (so other charts and their People page see them),
 * and keep their page's job title and "Reports to" in step with the chart.
 */
export async function saveLinkedDetails(userEmail: string, people: IOrgChartPerson[], index: PeopleIndex) {
  const byId = new Map(people.map(p => [p.id, p]));
  const writes: Promise<unknown>[] = [];
  const now = new Date();
  for (const p of people) {
    if (!p.staffId) continue;
    const row = index.rows.get(String(p.staffId));
    if (!row) continue;
    writes.push(
      Staff.updateOne(
        {_id: row._id, userEmail},
        {$set: {role: p.role, org: {bundles: p.bundles, lobs: p.lobs, workload: p.workload, comments: p.comments, engagement: p.engagement, updatedAt: now}}},
      ),
    );
    if (row.sectionId && row.categoryId) {
      // Top-of-chart people keep whatever "Reports to" their page already says
      const manager = p.managerId ? byId.get(p.managerId)?.name || '' : '';
      const set: Record<string, string> = {'person.title': p.role};
      if (manager) set['person.manager'] = manager;
      writes.push(VendorProfile.updateOne({userEmail, sectionId: row.sectionId}, {$set: set}));
    }
  }
  await Promise.all(writes);
}
