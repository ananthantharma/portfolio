import {DEFAULT_CATEGORIES} from '@/components/Tasks/types';
import NoteCategory from '@/models/NoteCategory';
import NoteSection from '@/models/NoteSection';
import Staff from '@/models/Staff';
import TaskCategorySettings from '@/models/TaskCategorySettings';
import TaskGroup from '@/models/TaskGroup';

export type CategoryItem = {key: string; label: string; short: string; color: string};
export const shapeCategories = (items: CategoryItem[]) => items.map(({key, label, short, color}) => ({key, label, short: short || label, color}));

/** Someone's task categories in order (the four built-in ones until they change them). */
export async function readTaskCategories(userEmail: string) {
  const saved = await TaskCategorySettings.findOne({userEmail}).lean();
  return shapeCategories(saved?.items?.length ? saved.items : DEFAULT_CATEGORIES);
}

/** Someone's own task groups, A–Z. Sorted here: the hosted database doesn't support collation. */
export async function readTaskGroups(userEmail: string) {
  const groups = await TaskGroup.find({userEmail}).lean();
  return groups.sort((a, b) => a.name.localeCompare(b.name, 'en', {sensitivity: 'base'}));
}

/** Every vendor, project and person: the sections of those notebooks. */
export async function readLinkable(userEmail: string) {
  const notebooks = await NoteCategory.find({userEmail, kind: {$in: ['vendor', 'project', 'people']}}).select('name kind').lean();
  const names = new Map(notebooks.map(n => [String(n._id), n.name]));
  const kinds = new Map(notebooks.map(n => [String(n._id), n.kind]));
  const sections = await NoteSection.find({userEmail, categoryId: {$in: [...names.keys()]}})
    .select('name categoryId')
    .sort({name: 1})
    .lean();
  return sections.map(s => ({
    _id: String(s._id),
    name: s.name,
    categoryId: String(s.categoryId),
    notebook: names.get(String(s.categoryId)) || '',
    kind: kinds.get(String(s.categoryId)) === 'project' ? 'project' : kinds.get(String(s.categoryId)) === 'people' ? 'person' : 'vendor',
  }));
}

/**
 * Everyone in a People notebook can be picked in "Assigned to": each person page gets a staff entry.
 * Pages are matched to an existing entry by name first (someone you'd already assigned work to),
 * renames follow the page, and entries whose page is gone are unlinked (their tasks keep the name).
 */
async function syncPeople(userEmail: string) {
  const notebooks = await NoteCategory.find({userEmail, kind: 'people'}).select('_id').lean();
  const sections = notebooks.length
    ? await NoteSection.find({userEmail, categoryId: {$in: notebooks.map(n => n._id)}}).select('name categoryId').lean()
    : [];
  const staff = await Staff.find({userEmail}).select('name sectionId').lean();
  const pageIds = new Set(sections.map(s => String(s._id)));
  const bySection = new Map(staff.filter(p => p.sectionId).map(p => [String(p.sectionId), p]));
  const unlinked = staff.filter(p => !p.sectionId || !pageIds.has(String(p.sectionId)));
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const writes: Promise<unknown>[] = [];

  for (const section of sections) {
    const id = String(section._id);
    const name = String(section.name || '').trim().slice(0, 120) || 'Unnamed';
    const linked = bySection.get(id);
    if (linked) {
      if (linked.name !== name) writes.push(Staff.updateOne({_id: linked._id, userEmail}, {$set: {name}}));
      continue;
    }
    const match = unlinked.findIndex(p => same(p.name, name));
    if (match >= 0) {
      const [person] = unlinked.splice(match, 1);
      writes.push(Staff.updateOne({_id: person._id, userEmail}, {$set: {sectionId: section._id, name}}));
    } else {
      writes.push(Staff.create({userEmail, name, sectionId: section._id}));
    }
  }
  // Pages that were deleted (or whose notebook is no longer a People notebook)
  const stale = unlinked.filter(p => p.sectionId).map(p => p._id);
  if (stale.length) writes.push(Staff.updateMany({_id: {$in: stale}, userEmail}, {$set: {sectionId: null}}));
  await Promise.all(writes);
  return new Map(sections.map(s => [String(s._id), String(s.categoryId)]));
}

/** Someone's staff list, A–Z, with the page each person has. */
export async function readStaff(userEmail: string) {
  let notebookOf = new Map<string, string>();
  try {
    notebookOf = await syncPeople(userEmail);
  } catch (error) {
    console.error('Staff: people sync failed:', error);
  }
  const staff = await Staff.find({userEmail}).select('name email role sectionId hidden').lean();
  staff.sort((a, b) => a.name.localeCompare(b.name, 'en', {sensitivity: 'base'}));
  return staff.map(p => {
    const sectionId = p.sectionId ? String(p.sectionId) : null;
    return {...p, sectionId: sectionId && notebookOf.has(sectionId) ? sectionId : null, categoryId: sectionId ? notebookOf.get(sectionId) || null : null};
  });
}
