/* eslint-disable @typescript-eslint/no-explicit-any */
// Task tools for AI apps: every field a task has in the Tasks screen can be read, set and changed.
import mongoose from 'mongoose';

import {DEFAULT_CATEGORIES} from '@/components/Tasks/types';
import dbConnect from '@/lib/dbConnect';
import {type ActivityEntry, logActivity} from '@/lib/projectActivity';
import NotePage from '@/models/NotePage';
import Staff from '@/models/Staff';
import TaskCategorySettings from '@/models/TaskCategorySettings';
import TaskGroup from '@/models/TaskGroup';
import TaskPage from '@/models/TaskPage';
import ToDo, {cleanExtraLinks, VENDOR_POPULATE} from '@/models/ToDo';

import {type Args, idOf, num, pick, profilePages, str, type Tool, ToolError} from './helpers';
import {escapeRegex, htmlToText, markdownToHtml, shortDate} from './text';

const PRIORITIES = ['High', 'Medium', 'Low', 'None'];
const STATUSES = ['todo', 'in-progress', 'done'];
const COLORS = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'];
const HIGHLIGHTS = ['red', 'blue', 'green'];
const REPEATS = ['none', 'daily', 'weekly', 'monthly', 'weekdays'];
const taskIsOpen = {isCompleted: {$ne: true}, status: {$ne: 'done'}};

const given = (a: Args, k: string) => a[k] !== undefined && a[k] !== null;
/** "" (or "none") means: clear this field. */
const clearing = (a: Args, k: string) => typeof a[k] === 'string' && /^(|none|null|clear)$/i.test((a[k] as string).trim());
const yes = (v: unknown) => v === true || v === 'true';
const list = (a: Args, k: string, max: number): string[] => {
  const v = a[k];
  if (!given(a, k)) return [];
  const arr = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : null;
  if (!arr) throw new ToolError(`"${k}" must be a list.`);
  return arr
    .map(x => String(x ?? '').trim())
    .filter(Boolean)
    .slice(0, max);
};

// ── Your categories, groups and staff ─────────────────────────────────────────
async function categories(userEmail: string) {
  const saved: any = await TaskCategorySettings.findOne({userEmail}).lean();
  const items: {key: string; label: string; short?: string}[] = saved?.items?.length ? saved.items : DEFAULT_CATEGORIES;
  return items.map(c => ({key: c.key, label: c.label, short: c.short || c.label}));
}
function matchCategory(cats: Awaited<ReturnType<typeof categories>>, want: string) {
  const w = want.trim().toLowerCase();
  const exact = cats.find(c => [c.key, c.label, c.short].some(x => x.toLowerCase() === w));
  if (exact) return exact;
  const partial = cats.filter(c => [c.key, c.label, c.short].some(x => x.toLowerCase().includes(w)));
  if (partial.length === 1) return partial[0];
  throw new ToolError(`No task category called "${want}". Categories: ${cats.map(c => `"${c.label}"`).join(', ')}.`);
}
const categoryLabel = (cats: Awaited<ReturnType<typeof categories>>, key?: string | null) =>
  (cats.find(c => c.key === (key && key !== 'follow-up' ? key : 'work')) || cats[0])?.label || 'Work';

// ── Reading the fields an AI sent ─────────────────────────────────────────────
interface Resolved {
  set: Record<string, any>;
  pageMarkdown: string;
  notes: string[]; // things worth telling the AI (e.g. a name not on the staff list)
}

async function readFields(a: Args, userEmail: string, mainBefore: unknown = null): Promise<Resolved> {
  const set: Record<string, any> = {};
  const notes: string[] = [];

  if (given(a, 'title')) set.title = str(a, 'title', {required: true, max: 300});
  if (given(a, 'notes')) set.notes = typeof a.notes === 'string' ? a.notes.slice(0, 20000) : '';
  if (given(a, 'due_date')) {
    if (clearing(a, 'due_date')) set.dueDate = null;
    else {
      const d = str(a, 'due_date', {max: 10});
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(new Date(`${d}T17:00:00Z`).getTime())) throw new ToolError('"due_date" must be a date like 2027-01-31 (or "" to clear it).');
      set.dueDate = new Date(`${d}T17:00:00Z`);
    }
  }
  if (given(a, 'priority')) {
    const p = PRIORITIES.find(x => x.toLowerCase() === str(a, 'priority').toLowerCase());
    if (!p) throw new ToolError(`"priority" must be one of ${PRIORITIES.join(', ')}.`);
    set.priority = p;
  }
  if (given(a, 'status')) {
    const s = str(a, 'status').toLowerCase().replace(/[\s_]+/g, '-');
    const status = s === 'in-progress' || s === 'doing' || s === 'started' ? 'in-progress' : s === 'done' || s === 'complete' || s === 'completed' ? 'done' : s === 'todo' || s === 'to-do' || s === 'open' ? 'todo' : '';
    if (!status) throw new ToolError(`"status" must be one of ${STATUSES.join(', ')}.`);
    set.status = status;
    set.isCompleted = status === 'done';
  }
  if (given(a, 'category')) set.bucket = clearing(a, 'category') ? null : matchCategory(await categories(userEmail), str(a, 'category')).key;
  if (given(a, 'group')) {
    if (clearing(a, 'group')) set.taskGroupId = null;
    else {
      const want = str(a, 'group', {max: 80});
      const groups = await TaskGroup.find({userEmail}).select('name').lean();
      try {
        set.taskGroupId = pick(groups as any[], want, 'task group')._id;
      } catch (e) {
        if (!yes(a.create_group)) throw new ToolError(`${(e as Error).message} Set create_group to true to make a new group called "${want}".`);
        set.taskGroupId = (await TaskGroup.create({userEmail, name: want}))._id;
        notes.push(`made a new group "${want}"`);
      }
    }
  }
  const pages = given(a, 'page') || given(a, 'also_linked_to') ? await profilePages(userEmail) : [];
  if (given(a, 'page')) set.vendorSectionId = clearing(a, 'page') ? null : pick(pages, str(a, 'page'), 'project, vendor or person')._id;
  if (given(a, 'also_linked_to')) {
    const ids = list(a, 'also_linked_to', 20).map(n => String(pick(pages, n, 'project, vendor or person')._id));
    set.alsoLinkedTo = cleanExtraLinks(ids, set.vendorSectionId !== undefined ? set.vendorSectionId : mainBefore);
  }
  if (given(a, 'assigned_to')) {
    if (clearing(a, 'assigned_to')) set.assignedTo = null;
    else {
      const want = str(a, 'assigned_to', {max: 120});
      const staff: any[] = await Staff.find({userEmail}).select('name email').lean();
      try {
        const s = pick(staff, want, 'staff member');
        set.assignedTo = {staffId: s._id, name: s.name, email: s.email || ''};
      } catch {
        set.assignedTo = {staffId: null, name: want, email: str(a, 'assigned_to_email', {max: 200})};
        notes.push(`"${want}" isn't on your staff list, so the name was saved as typed`);
      }
    }
  }
  if (given(a, 'tags')) set.tags = [...new Set(list(a, 'tags', 20).map(t => t.replace(/^#/, '').slice(0, 40)))];
  if (given(a, 'subtasks')) {
    set.subtasks = list(a, 'subtasks', 50).map(t => {
      const done = /^\[(x|X)\]\s*/.test(t);
      return {title: t.replace(/^\[( |x|X)?\]\s*/, '').slice(0, 300), isCompleted: done};
    });
  }
  if (given(a, 'estimated_minutes')) set.estimatedTime = num(a, 'estimated_minutes', 0, 0, 100000);
  if (given(a, 'actual_minutes')) set.actualMinutes = num(a, 'actual_minutes', 0, 0, 100000);
  if (given(a, 'color')) {
    if (clearing(a, 'color')) set.color = null;
    else {
      const c = str(a, 'color').toLowerCase();
      if (!COLORS.includes(c)) throw new ToolError(`"color" must be one of ${COLORS.join(', ')} (or "" to clear).`);
      set.color = c;
    }
  }
  if (given(a, 'highlight')) {
    if (clearing(a, 'highlight')) Object.assign(set, {hasNeonBorder: false, neonColor: null});
    else {
      const h = str(a, 'highlight').toLowerCase();
      if (!HIGHLIGHTS.includes(h)) throw new ToolError(`"highlight" must be one of ${HIGHLIGHTS.join(', ')} (or "none").`);
      Object.assign(set, {hasNeonBorder: true, neonColor: h});
    }
  }
  if (given(a, 'repeat')) {
    const r = str(a, 'repeat').toLowerCase();
    if (!REPEATS.includes(r)) throw new ToolError(`"repeat" must be one of ${REPEATS.join(', ')}.`);
    set.recurrence = {freq: r, interval: num(a, 'repeat_every', 1, 1, 365)};
  } else if (given(a, 'repeat_every')) throw new ToolError('Give "repeat" too (daily, weekly, monthly or weekdays).');
  if (given(a, 'email_subject')) set.emailSubject = typeof a.email_subject === 'string' ? a.email_subject.trim().slice(0, 500) : '';
  if (given(a, 'blocked_by')) {
    const ids = list(a, 'blocked_by', 20);
    if (ids.some(id => !mongoose.isValidObjectId(id))) throw new ToolError('"blocked_by" must be task ids (from list_tasks).');
    const found = await ToDo.find({userEmail, _id: {$in: ids}}).select('_id').lean();
    if (found.length !== new Set(ids).size) throw new ToolError('Some "blocked_by" ids are not your tasks.');
    set.blockedBy = found.map(t => t._id);
  }
  if (given(a, 'source_note_id')) {
    if (clearing(a, 'source_note_id')) set.sourcePageId = null;
    else {
      const note = await NotePage.findOne({_id: idOf(a, 'source_note_id'), userEmail}).select('_id').lean();
      if (!note) throw new ToolError('No note with that "source_note_id".');
      set.sourcePageId = note._id;
    }
  }
  if (given(a, 'archived')) set.isArchived = yes(a.archived);
  if (given(a, 'is_template')) set.isTemplate = yes(a.is_template);
  const pageMarkdown = typeof a.page_content === 'string' ? a.page_content.slice(0, 100000) : '';
  return {set, pageMarkdown, notes};
}

/** Add Markdown to the task's own page (made if it has none yet). */
async function addToTaskPage(userEmail: string, taskId: unknown, markdown: string) {
  if (!markdown.trim()) return;
  const html = markdownToHtml(markdown);
  const page = await TaskPage.findOne({userEmail, taskId});
  if (page) {
    page.content = `${page.content || ''}${html}`;
    await page.save();
  } else {
    await TaskPage.create({userEmail, taskId, content: html});
  }
  await ToDo.updateOne({_id: taskId, userEmail}, {$set: {hasPage: true}});
}

// ── Describing a task ─────────────────────────────────────────────────────────
async function describe(userEmail: string, id: unknown, {full = false} = {}) {
  const t: any = await ToDo.findOne({_id: id, userEmail})
    .select('-attachments.data')
    .populate(VENDOR_POPULATE(userEmail))
    .populate({path: 'taskGroupId', select: 'name', match: {userEmail}})
    .populate({path: 'sourcePageId', select: 'title', match: {userEmail}})
    .lean();
  if (!t) throw new ToolError('No task with that id.');
  const cats = await categories(userEmail);
  const done = t.isCompleted || t.status === 'done';
  const rows: [string, string][] = [
    ['Status', done ? `done${t.completedAt ? ` (${shortDate(t.completedAt)})` : ''}` : t.status === 'in-progress' ? 'in progress' : 'to do'],
    ['Due', t.dueDate ? shortDate(t.dueDate) : 'no due date'],
    ['Priority', t.priority || 'None'],
    ['Category', categoryLabel(cats, t.bucket)],
    ['Group', t.taskGroupId?.name || ''],
    ['Project / vendor / person', t.vendorSectionId?.name || ''],
    ['Also linked to', (t.alsoLinkedTo || []).map((x: any) => x?.name).filter(Boolean).join(', ')],
    ['Assigned to', t.assignedTo?.name ? `${t.assignedTo.name}${t.assignedTo.email ? ` <${t.assignedTo.email}>` : ''}` : ''],
    ['Tags', (t.tags || []).map((x: string) => `#${x}`).join(' ')],
    ['Colour', t.color || ''],
    ['Highlight', t.hasNeonBorder ? t.neonColor || 'on' : ''],
    ['Repeats', t.recurrence?.freq && t.recurrence.freq !== 'none' ? `${t.recurrence.freq}${t.recurrence.interval > 1 ? ` (every ${t.recurrence.interval})` : ''}` : ''],
    ['Estimate', t.estimatedTime ? `${t.estimatedTime} min` : ''],
    ['Time spent', t.actualMinutes ? `${t.actualMinutes} min` : ''],
    ['Email subject', t.emailSubject || ''],
    ['From note', t.sourcePageId?.title ? `${t.sourcePageId.title} (id ${t.sourcePageId._id})` : ''],
    ['Blocked by', (t.blockedBy || []).map(String).join(', ')],
    ['Archived', t.isArchived ? 'yes' : ''],
    ['Template', t.isTemplate ? 'yes' : ''],
    ['Attachments', (t.attachments || []).map((x: any) => x.name).join(', ')],
  ];
  const lines = [`**${t.title}** — id ${t._id}`, ...rows.filter(([, v]) => v).map(([k, v]) => `- ${k}: ${v}`)];
  if (t.subtasks?.length) lines.push('- Steps:', ...t.subtasks.map((s: any) => `  - [${s.isCompleted ? 'x' : ' '}] ${s.title}`));
  if (full) {
    if (t.notes) lines.push('', '### Description', t.notes);
    if (t.hasPage) {
      const page: any = await TaskPage.findOne({userEmail, taskId: t._id}).select('content').lean();
      const text = htmlToText(page?.content || '');
      if (text) lines.push('', '### Task page', text.length > 40000 ? `${text.slice(0, 40000)}…` : text);
    }
  } else if (t.notes) lines.push(`- Description: ${t.notes.length > 300 ? `${t.notes.slice(0, 300)}…` : t.notes}`);
  return {text: lines.join('\n'), title: t.title as string};
}

// ── Input schema shared by create and update ──────────────────────────────────
const FIELDS: Record<string, unknown> = {
  title: {type: 'string', description: 'What needs doing'},
  notes: {type: 'string', description: 'The description (the DESCRIPTION box)'},
  due_date: {type: 'string', description: 'Due date as YYYY-MM-DD'},
  priority: {type: 'string', enum: PRIORITIES},
  status: {type: 'string', enum: STATUSES, description: 'todo (default), in-progress or done'},
  category: {type: 'string', description: 'Task category (sidebar tab), e.g. Work, Personal – short term, Career, or one the user added. See list_task_options.'},
  group: {type: 'string', description: 'Task group: a heading in the task list for tasks not tied to a project or vendor. See list_task_options.'},
  create_group: {type: 'boolean', description: 'Make the group if no group has that name'},
  page: {type: 'string', description: 'The main project, vendor or person it belongs to (name or id). Not a category.'},
  also_linked_to: {type: 'array', items: {type: 'string'}, description: 'More projects, vendors or people it relates to'},
  assigned_to: {type: 'string', description: 'Who it is handed to: a staff member’s name (see list_task_options) or any name'},
  assigned_to_email: {type: 'string', description: 'Email for an assignee who isn’t on the staff list'},
  tags: {type: 'array', items: {type: 'string'}},
  subtasks: {type: 'array', items: {type: 'string'}, description: 'Steps (checklist). Start one with "[x] " if it is already done. Replaces the whole list.'},
  estimated_minutes: {type: 'number', description: 'Time estimate in minutes'},
  actual_minutes: {type: 'number', description: 'Time spent so far in minutes'},
  color: {type: 'string', enum: COLORS, description: 'Colour code shown in the task lists'},
  highlight: {type: 'string', enum: [...HIGHLIGHTS, 'none'], description: 'Glowing border to make it stand out'},
  repeat: {type: 'string', enum: REPEATS, description: 'Make it a repeating task'},
  repeat_every: {type: 'number', description: 'With repeat: every N days / weeks / months (default 1)'},
  email_subject: {type: 'string', description: 'Subject line of the email it came from (for finding it in Outlook)'},
  blocked_by: {type: 'array', items: {type: 'string'}, description: 'Ids of tasks that must be done first'},
  source_note_id: {type: 'string', description: 'Id of the note this task came from'},
  page_content: {type: 'string', description: 'Markdown for the task’s own page (longer notes, meeting details…). On update this is added to the end.'},
};

// ── Tools ─────────────────────────────────────────────────────────────────────
export const TASK_TOOLS: Tool[] = [
  {
    name: 'list_task_options',
    title: 'Task categories, groups and staff',
    description: 'The choices for task fields: the user’s task categories, task groups, staff (for assigned_to), and the allowed priorities, statuses, colours and repeats.',
    inputSchema: {type: 'object', properties: {}, additionalProperties: false},
    annotations: {readOnlyHint: true},
    async run(_a, userEmail) {
      await dbConnect();
      const [cats, groups, staff] = await Promise.all([
        categories(userEmail),
        TaskGroup.find({userEmail}).select('name').sort({name: 1}).lean(),
        Staff.find({userEmail, hidden: {$ne: true}}).select('name email role').sort({name: 1}).lean(),
      ]);
      const text = [
        `Categories: ${cats.map(c => `${c.label} (${c.key})`).join(', ')}`,
        `Groups: ${groups.map((g: any) => g.name).join(', ') || 'none yet'}`,
        `Staff: ${staff.map((s: any) => `${s.name}${s.role ? ` – ${s.role}` : ''}${s.email ? ` <${s.email}>` : ''}`).join('; ') || 'none'}`,
        `Priorities: ${PRIORITIES.join(', ')} · Statuses: ${STATUSES.join(', ')} · Colours: ${COLORS.join(', ')} · Highlights: ${HIGHLIGHTS.join(', ')} · Repeat: ${REPEATS.join(', ')}`,
        'Projects, vendors and people for "page" are the sections of those notebooks (see list_notebooks).',
      ].join('\n');
      return {text, summary: 'options'};
    },
  },
  {
    name: 'list_tasks',
    title: 'List tasks',
    description: 'List tasks. By default the open ones, soonest due first. Filter by status, due date, words, category, group, project / vendor / person, assignee or tag.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {type: 'string', enum: ['open', 'in-progress', 'done', 'all'], description: 'open (default: to do + in progress), in-progress, done (finished in the last 30 days) or all'},
        due: {type: 'string', enum: ['any', 'overdue', 'today', 'week'], description: 'Only tasks overdue, due today, or due in the next 7 days'},
        search: {type: 'string', description: 'Words in the title, description or tags'},
        category: {type: 'string', description: 'A task category'},
        group: {type: 'string', description: 'A task group'},
        page: {type: 'string', description: 'A project, vendor or person (name or id)'},
        assigned_to: {type: 'string', description: 'Who it is assigned to'},
        tag: {type: 'string'},
        include_archived: {type: 'boolean'},
        limit: {type: 'number', description: 'Most tasks to return (default 40, max 100)'},
      },
      additionalProperties: false,
    },
    annotations: {readOnlyHint: true},
    async run(a, userEmail) {
      await dbConnect();
      const status = str(a, 'status') || 'open';
      const due = str(a, 'due') || 'any';
      const limit = num(a, 'limit', 40, 1, 100);
      const and: any[] = [{userEmail, isTemplate: {$ne: true}}];
      if (!yes(a.include_archived)) and.push({isArchived: {$ne: true}});
      if (status === 'open') and.push(taskIsOpen);
      if (status === 'in-progress') and.push(taskIsOpen, {status: 'in-progress'});
      if (status === 'done') {
        const since = new Date(Date.now() - 30 * 864e5);
        and.push({$or: [{isCompleted: true}, {status: 'done'}]}, {$or: [{completedAt: {$gte: since}}, {completedAt: null, updatedAt: {$gte: since}}]});
      }
      const now = new Date();
      const endOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59));
      const startOfToday = new Date(endOfToday.getTime() - 864e5 + 1000);
      if (due === 'overdue') and.push({dueDate: {$lt: startOfToday}});
      if (due === 'today') and.push({dueDate: {$gte: startOfToday, $lte: endOfToday}});
      if (due === 'week') and.push({dueDate: {$lte: new Date(endOfToday.getTime() + 7 * 864e5)}});
      const search = str(a, 'search', {max: 200});
      if (search) {
        const rx = {$regex: escapeRegex(search), $options: 'i'};
        and.push({$or: [{title: rx}, {notes: rx}, {tags: rx}]});
      }
      const cats = await categories(userEmail);
      if (str(a, 'category')) {
        const key = matchCategory(cats, str(a, 'category')).key;
        and.push(key === 'work' ? {$or: [{bucket: 'work'}, {bucket: null}, {bucket: 'follow-up'}, {bucket: {$exists: false}}]} : {bucket: key});
      }
      if (str(a, 'group')) {
        const groups = await TaskGroup.find({userEmail}).select('name').lean();
        and.push({taskGroupId: pick(groups as any[], str(a, 'group'), 'task group')._id});
      }
      let pageName = '';
      if (str(a, 'page')) {
        const p = pick(await profilePages(userEmail), str(a, 'page'), 'project, vendor or person');
        pageName = p.name;
        and.push({$or: [{vendorSectionId: p._id}, {alsoLinkedTo: p._id}]});
      }
      if (str(a, 'assigned_to')) and.push({'assignedTo.name': {$regex: escapeRegex(str(a, 'assigned_to')), $options: 'i'}});
      if (str(a, 'tag')) and.push({tags: {$regex: `^#?${escapeRegex(str(a, 'tag').replace(/^#/, ''))}$`, $options: 'i'}});

      const tasks: any[] = await ToDo.find({$and: and})
        .select('title dueDate priority status isCompleted completedAt vendorSectionId assignedTo subtasks bucket taskGroupId tags color hasNeonBorder recurrence')
        .populate({path: 'vendorSectionId', select: 'name', match: {userEmail}})
        .populate({path: 'taskGroupId', select: 'name', match: {userEmail}})
        .limit(500)
        .lean();
      const far = 8.64e15;
      tasks.sort((x, y) =>
        status === 'done'
          ? new Date(y.completedAt || 0).getTime() - new Date(x.completedAt || 0).getTime()
          : (x.dueDate ? new Date(x.dueDate).getTime() : far) - (y.dueDate ? new Date(y.dueDate).getTime() : far),
      );
      const shown = tasks.slice(0, limit);
      if (!shown.length) return {text: `No ${status === 'all' ? '' : `${status} `}tasks${pageName ? ` for ${pageName}` : ''} match.`, summary: '0 tasks'};
      const text = shown
        .map(t => {
          const done = t.isCompleted || t.status === 'done';
          const bits = [
            done ? `done${t.completedAt ? ` ${shortDate(t.completedAt)}` : ''}` : t.status === 'in-progress' ? 'in progress' : '',
            t.dueDate ? `due ${shortDate(t.dueDate)}` : 'no due date',
            t.priority && t.priority !== 'None' ? `${t.priority} priority` : '',
            categoryLabel(cats, t.bucket),
            t.taskGroupId?.name ? `group ${t.taskGroupId.name}` : '',
            t.vendorSectionId?.name || '',
            t.assignedTo?.name ? `assigned to ${t.assignedTo.name}` : '',
            t.tags?.length ? t.tags.map((x: string) => `#${x}`).join(' ') : '',
            t.subtasks?.length ? `${t.subtasks.filter((s: any) => s.isCompleted).length}/${t.subtasks.length} steps done` : '',
            t.recurrence?.freq && t.recurrence.freq !== 'none' ? `repeats ${t.recurrence.freq}` : '',
          ].filter(Boolean);
          return `- ${t.title} — ${bits.join(', ')} — id ${t._id}`;
        })
        .join('\n');
      return {text: `${text}${tasks.length > shown.length ? `\n\n(${tasks.length - shown.length} more not shown)` : ''}`, summary: `${shown.length} tasks`};
    },
  },
  {
    name: 'get_task',
    title: 'Read a task',
    description: 'Every detail of one task, by id: all fields, steps, description and its task page.',
    inputSchema: {type: 'object', properties: {id: {type: 'string', description: 'The task id'}}, required: ['id'], additionalProperties: false},
    annotations: {readOnlyHint: true},
    async run(a, userEmail) {
      await dbConnect();
      const d = await describe(userEmail, idOf(a, 'id'), {full: true});
      return {text: d.text, summary: d.title};
    },
  },
  {
    name: 'create_task',
    title: 'Create a task',
    description:
      'Add a task. Only the title is required; any other field can be set too: description, due date, priority, status, category, group, project / vendor / person, assignee, tags, steps, estimate, colour, highlight, repeat, email subject, blockers, source note and the task’s own page. Use list_task_options for categories, groups and staff.',
    inputSchema: {type: 'object', properties: FIELDS, required: ['title'], additionalProperties: false},
    annotations: {readOnlyHint: false, destructiveHint: false},
    async run(a, userEmail) {
      await dbConnect();
      const {set, pageMarkdown, notes} = await readFields(a, userEmail);
      if (!set.title) throw new ToolError('"title" is required.');
      const status = set.status || 'todo';
      const task = await ToDo.create({
        priority: 'None',
        ...set,
        userEmail,
        status,
        isCompleted: status === 'done',
        completedAt: status === 'done' ? new Date() : null,
        aiGenerated: true,
        aiContext: 'Created through the AI connector',
      });
      await addToTaskPage(userEmail, task._id, pageMarkdown);
      if (task.vendorSectionId) await logActivity(userEmail, task.vendorSectionId, {type: 'task', action: 'created', label: 'Task created', title: task.title, refId: String(task._id)});
      const d = await describe(userEmail, task._id);
      return {text: `Created:\n${d.text}${notes.length ? `\n\nNote: ${notes.join('; ')}.` : ''}`, summary: task.title};
    },
  },
  {
    name: 'update_task',
    title: 'Change a task',
    description:
      'Change any fields of a task, by id. Only the fields you give change. Pass "" to clear a field (due_date, category, group, page, assigned_to, color, highlight, source_note_id). subtasks replaces the whole list (read it first with get_task); page_content is added to the end of the task’s page. archived hides it from the lists without deleting it.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {type: 'string', description: 'The task id'},
        ...FIELDS,
        archived: {type: 'boolean', description: 'Archive (true) or bring back (false)'},
        is_template: {type: 'boolean', description: 'Keep it as a reusable template'},
      },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: {readOnlyHint: false, destructiveHint: false},
    async run(a, userEmail) {
      await dbConnect();
      const id = idOf(a, 'id');
      const before: any = await ToDo.findOne({_id: id, userEmail}).select('title isCompleted status vendorSectionId alsoLinkedTo').lean();
      if (!before) throw new ToolError('No task with that id.');
      const {set, pageMarkdown, notes} = await readFields(a, userEmail, before.vendorSectionId);
      if (!Object.keys(set).length && !pageMarkdown.trim()) throw new ToolError('Nothing to change: give at least one field.');
      // The main link is never also an extra one
      if (set.vendorSectionId && set.alsoLinkedTo === undefined && before.alsoLinkedTo?.some((x: any) => String(x) === String(set.vendorSectionId)))
        set.alsoLinkedTo = cleanExtraLinks(before.alsoLinkedTo, set.vendorSectionId);
      const wasDone = before.isCompleted || before.status === 'done';
      if (set.isCompleted === true && !wasDone) set.completedAt = new Date();
      if (set.isCompleted === false) set.completedAt = null;
      if (Object.keys(set).length) await ToDo.updateOne({_id: id, userEmail}, {$set: set}, {runValidators: true});
      await addToTaskPage(userEmail, id, pageMarkdown);

      const after: any = await ToDo.findOne({_id: id, userEmail}).select('title isCompleted status vendorSectionId').lean();
      const vendorId = String(after?.vendorSectionId || '');
      if (vendorId && after) {
        const entries: ActivityEntry[] = [];
        const isDone = after.isCompleted || after.status === 'done';
        if (String(before.vendorSectionId || '') !== vendorId) entries.push({type: 'task', action: 'linked', label: 'Task linked', title: after.title, refId: id});
        if (!wasDone && isDone) entries.push({type: 'task', action: 'completed', label: 'Task completed', title: after.title, refId: id});
        if (wasDone && !isDone) entries.push({type: 'task', action: 'reopened', label: 'Task reopened', title: after.title, refId: id});
        await logActivity(userEmail, vendorId, entries);
      }
      const d = await describe(userEmail, id);
      return {text: `Updated:\n${d.text}${notes.length ? `\n\nNote: ${notes.join('; ')}.` : ''}`, summary: d.title};
    },
  },
  {
    name: 'complete_task',
    title: 'Mark a task done',
    description: 'Mark a task as done, by id (from list_tasks).',
    inputSchema: {type: 'object', properties: {id: {type: 'string', description: 'The task id'}}, required: ['id'], additionalProperties: false},
    annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: true},
    async run(a, userEmail) {
      await dbConnect();
      const task: any = await ToDo.findOne({_id: idOf(a, 'id'), userEmail}).select('title isCompleted status vendorSectionId').lean();
      if (!task) throw new ToolError('No task with that id.');
      if (task.isCompleted || task.status === 'done') return {text: `"${task.title}" was already done.`, summary: task.title};
      await ToDo.updateOne({_id: task._id, userEmail}, {$set: {isCompleted: true, status: 'done', completedAt: new Date()}});
      if (task.vendorSectionId) await logActivity(userEmail, task.vendorSectionId, {type: 'task', action: 'completed', label: 'Task completed', title: task.title, refId: String(task._id)});
      return {text: `Marked "${task.title}" done.`, summary: task.title};
    },
  },
];
