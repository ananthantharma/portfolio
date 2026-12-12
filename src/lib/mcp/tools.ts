/* eslint-disable @typescript-eslint/no-explicit-any */
// What an AI app (Claude) can do in your workspace through /api/mcp. Everything is limited to the
// signed-in owner of the token, and nothing here deletes anything.
import mongoose from 'mongoose';

import {cleanTags, faviconFor} from '@/lib/bookmarkFields';
import dbConnect from '@/lib/dbConnect';
import {readLinkPreview} from '@/lib/linkPreview';
import {getClientPromise} from '@/lib/mongodb';
import {logActivity} from '@/lib/projectActivity';
import Contact from '@/models/Contact';
import NoteCategory from '@/models/NoteCategory';
import NotePage from '@/models/NotePage';
import NoteSection from '@/models/NoteSection';
import ToDo from '@/models/ToDo';

import {escapeRegex, htmlToText, markdownToHtml, shortDate, snippetAround} from './text';

/** A problem the AI should see and can fix (wrong name, missing field…). */
export class ToolError extends Error {}

type Args = Record<string, unknown>;
export interface ToolResult {
  text: string;
  /** One line for the activity log */
  summary: string;
}
export interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: {readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean};
  run: (args: Args, userEmail: string) => Promise<ToolResult>;
}

// ── Reading arguments ─────────────────────────────────────────────────────────
const str = (a: Args, key: string, {required = false, max = 2000} = {}) => {
  const v = a[key];
  if (v === undefined || v === null || v === '') {
    if (required) throw new ToolError(`"${key}" is required.`);
    return '';
  }
  if (typeof v !== 'string') throw new ToolError(`"${key}" must be text.`);
  return v.trim().slice(0, max);
};
const num = (a: Args, key: string, fallback: number, min: number, max: number) => {
  const v = Number(a[key]);
  return Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
};
const idOf = (a: Args, key: string) => {
  const v = str(a, key, {required: true, max: 40});
  if (!mongoose.isValidObjectId(v)) throw new ToolError(`"${key}" is not a valid id. Use an id returned by another tool.`);
  return v;
};

// ── Finding notebooks, sections and pages by name ─────────────────────────────
type Named = {_id: any; name: string};
/** By id, exact name (any case), or a unique partial match; otherwise a helpful error listing the choices. */
function pick<T extends Named>(list: T[], want: string, what: string): T {
  const w = want.trim().toLowerCase();
  const byId = list.find(x => String(x._id) === want.trim());
  if (byId) return byId;
  const exact = list.filter(x => x.name.trim().toLowerCase() === w);
  if (exact.length === 1) return exact[0];
  const partial = list.filter(x => x.name.toLowerCase().includes(w));
  if (partial.length === 1) return partial[0];
  const options = (partial.length ? partial : list).slice(0, 40).map(x => `"${x.name}"`);
  throw new ToolError(
    partial.length > 1 ? `More than one ${what} matches "${want}": ${options.join(', ')}. Be more specific.` : `No ${what} called "${want}". ${list.length ? `Choices: ${options.join(', ')}.` : `There are no ${what}s yet.`}`,
  );
}

const KIND_LABEL: Record<string, string> = {vendor: 'vendor', project: 'project', people: 'person', standard: 'notebook'};

/** Every project, vendor and person page (sections of those notebooks). */
async function profilePages(userEmail: string) {
  const books = await NoteCategory.find({userEmail, kind: {$in: ['vendor', 'project', 'people']}})
    .select('name kind')
    .lean();
  const kind = new Map(books.map(b => [String(b._id), b.kind as string]));
  const sections = await NoteSection.find({userEmail, categoryId: {$in: books.map(b => b._id)}})
    .select('name categoryId')
    .lean();
  return sections.map(s => ({_id: s._id, name: s.name, kind: kind.get(String(s.categoryId)) || 'vendor'}));
}

/** "Notebook › Section" for a list of pages. */
async function locations(userEmail: string, pages: any[]) {
  const sectionIds = [...new Set(pages.map(p => p.sectionId && String(p.sectionId)).filter(Boolean))];
  const sections = sectionIds.length ? await NoteSection.find({userEmail, _id: {$in: sectionIds}}).select('name categoryId').lean() : [];
  const catIds = [...new Set([...sections.map(s => String(s.categoryId)), ...pages.map(p => p.categoryId && String(p.categoryId)).filter(Boolean)])];
  const cats = catIds.length ? await NoteCategory.find({userEmail, _id: {$in: catIds}}).select('name').lean() : [];
  const catName = new Map(cats.map(c => [String(c._id), c.name]));
  const sec = new Map(sections.map(s => [String(s._id), s]));
  return (p: any) => {
    const s = p.sectionId ? sec.get(String(p.sectionId)) : null;
    if (s) return `${catName.get(String(s.categoryId)) || '?'} › ${s.name}`;
    return catName.get(String(p.categoryId)) || 'Unfiled';
  };
}

const bookmarksCol = async () => (await getClientPromise()).db(process.env.MONGODB_DB || 'qt_portfolio').collection('bookmarks');
const linkKey = (url: string) => {
  try {
    const u = new URL(/^[a-z]+:/i.test(url) ? url : `https://${url}`);
    return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/$/, '')}`.toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
};
const taskIsOpen = {isCompleted: {$ne: true}, status: {$ne: 'done'}};
const pageCollection = (kind: string) => (kind === 'project' ? 'Projects' : kind === 'people' ? 'People' : 'Vendors');

// ── Tools ─────────────────────────────────────────────────────────────────────
export const TOOLS: Tool[] = [
  {
    name: 'list_notebooks',
    title: 'List notebooks',
    description:
      'List the notebooks and the sections inside each. Vendor, project and people notebooks hold one section per vendor, project or person. Use this to find where a new note should go.',
    inputSchema: {type: 'object', properties: {}, additionalProperties: false},
    annotations: {readOnlyHint: true},
    async run(_a, userEmail) {
      await dbConnect();
      const books = await NoteCategory.find({userEmail}).select('name kind order').sort({order: 1}).lean();
      const sections = await NoteSection.find({userEmail}).select('name categoryId order').sort({order: 1}).lean();
      const lines = books.map(b => {
        const own = sections.filter(s => String(s.categoryId) === String(b._id));
        const kind = b.kind && b.kind !== 'standard' ? ` (${KIND_LABEL[b.kind]} notebook)` : '';
        return [`## ${b.name}${kind} — id ${b._id}`, ...own.map(s => `- ${s.name} — id ${s._id}`)].join('\n');
      });
      return {text: lines.join('\n\n') || 'No notebooks yet.', summary: `${books.length} notebooks`};
    },
  },
  {
    name: 'search_notes',
    title: 'Search notes',
    description: 'Search notes by words in their title or text. Returns matching notes with their notebook, a snippet and an id (use get_note to read one in full).',
    inputSchema: {
      type: 'object',
      properties: {
        query: {type: 'string', description: 'Words to look for'},
        notebook: {type: 'string', description: 'Optional: only notes in this notebook (name or id)'},
        limit: {type: 'number', description: 'Most results to return (default 10, max 30)'},
      },
      required: ['query'],
      additionalProperties: false,
    },
    annotations: {readOnlyHint: true},
    async run(a, userEmail) {
      await dbConnect();
      const query = str(a, 'query', {required: true, max: 200});
      const limit = num(a, 'limit', 10, 1, 30);
      const rx = {$regex: escapeRegex(query), $options: 'i'};
      const filter: any = {userEmail, $or: [{title: rx}, {'tabs.title': rx}, {searchText: rx}, {'tabs.content': rx}]};
      if (str(a, 'notebook')) {
        const books = await NoteCategory.find({userEmail}).select('name').lean();
        const book = pick(books, str(a, 'notebook'), 'notebook');
        const secs = await NoteSection.find({userEmail, categoryId: book._id}).select('_id').lean();
        filter.$and = [{$or: [{categoryId: book._id}, {sectionId: {$in: secs.map(s => s._id)}}]}];
      }
      const pages = await NotePage.find(filter).select('title sectionId categoryId updatedAt noteDate +searchText').sort({updatedAt: -1}).limit(limit).lean();
      if (!pages.length) return {text: `No notes match "${query}".`, summary: `"${query}": 0`};
      const where = await locations(userEmail, pages);
      const text = pages
        .map((p: any) => {
          const snip = snippetAround(p.searchText || '', query);
          return `- **${p.title}** (${where(p)}) — id ${p._id}, updated ${shortDate(p.updatedAt)}${snip ? `\n  ${snip}` : ''}`;
        })
        .join('\n');
      return {text, summary: `"${query}": ${pages.length}`};
    },
  },
  {
    name: 'get_note',
    title: 'Read a note',
    description: 'Read one note in full (all its tabs) as text, by id.',
    inputSchema: {type: 'object', properties: {id: {type: 'string', description: 'The note id'}}, required: ['id'], additionalProperties: false},
    annotations: {readOnlyHint: true},
    async run(a, userEmail) {
      await dbConnect();
      const page: any = await NotePage.findOne({_id: idOf(a, 'id'), userEmail}).lean();
      if (!page) throw new ToolError('No note with that id.');
      const where = await locations(userEmail, [page]);
      const tabs = [...(page.tabs || [])].sort((x: any, y: any) => (x.order || 0) - (y.order || 0));
      const body = tabs.length ? tabs.map((t: any) => `### Tab: ${t.title}\n${htmlToText(t.content) || '(empty)'}`).join('\n\n') : htmlToText(page.content) || '(empty)';
      const head = `# ${page.title}\n${where(page)} · created ${shortDate(page.createdAt)} · updated ${shortDate(page.updatedAt)}${page.noteDate ? ` · about ${shortDate(page.noteDate)}` : ''}`;
      const text = `${head}\n\n${body}`;
      return {text: text.length > 60000 ? `${text.slice(0, 60000)}\n\n[…the rest of this note was cut off]` : text, summary: page.title};
    },
  },
  {
    name: 'create_note',
    title: 'Create a note',
    description:
      'Create a new note. Put it in a notebook, and optionally a section of that notebook (for vendor, project and people notebooks the section is the vendor, project or person). Content is Markdown: headings, bullet and numbered lists, **bold**, links.',
    inputSchema: {
      type: 'object',
      properties: {
        title: {type: 'string', description: 'Note title (up to 100 characters)'},
        content: {type: 'string', description: 'The note body in Markdown'},
        notebook: {type: 'string', description: 'Notebook name or id (see list_notebooks)'},
        section: {type: 'string', description: 'Optional section name or id inside the notebook'},
        tab_title: {type: 'string', description: 'Optional name for the note’s first tab (default "Main")'},
      },
      required: ['title', 'content', 'notebook'],
      additionalProperties: false,
    },
    annotations: {readOnlyHint: false, destructiveHint: false},
    async run(a, userEmail) {
      await dbConnect();
      const title = str(a, 'title', {required: true, max: 100});
      const html = markdownToHtml(str(a, 'content', {required: true, max: 100000}));
      const books = await NoteCategory.find({userEmail}).select('name kind').lean();
      const book = pick(books, str(a, 'notebook', {required: true}), 'notebook');
      let section: any = null;
      if (str(a, 'section')) {
        const secs = await NoteSection.find({userEmail, categoryId: book._id}).select('name').lean();
        section = pick(secs, str(a, 'section'), `section in "${book.name}"`);
      }
      const scope = section ? {sectionId: section._id} : {categoryId: book._id, sectionId: null};
      const order = await NotePage.countDocuments({userEmail, ...scope});
      const page = await NotePage.create({
        userEmail,
        title,
        tabs: [{title: str(a, 'tab_title', {max: 60}) || 'Main', content: html, order: 0}],
        sectionId: section?._id || null,
        categoryId: section ? null : book._id,
        order,
        noteDate: new Date(),
      });
      if (section) await logActivity(userEmail, section._id, {type: 'note', action: 'created', label: 'Note added', title, refId: String(page._id)});
      return {text: `Created note "${title}" in ${book.name}${section ? ` › ${section.name}` : ''} (id ${page._id}).`, summary: title};
    },
  },
  {
    name: 'append_to_note',
    title: 'Add to a note',
    description: 'Add text to the end of an existing note (its first tab, or a named tab). Content is Markdown. Nothing already in the note is changed.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {type: 'string', description: 'The note id'},
        content: {type: 'string', description: 'Markdown to add'},
        tab_title: {type: 'string', description: 'Optional: the tab to add to (a new tab is made if none has this name)'},
      },
      required: ['id', 'content'],
      additionalProperties: false,
    },
    annotations: {readOnlyHint: false, destructiveHint: false},
    async run(a, userEmail) {
      await dbConnect();
      const page: any = await NotePage.findOne({_id: idOf(a, 'id'), userEmail});
      if (!page) throw new ToolError('No note with that id.');
      const html = markdownToHtml(str(a, 'content', {required: true, max: 100000}));
      const want = str(a, 'tab_title', {max: 60});
      const tabs = page.tabs || [];
      let tab = want ? tabs.find((t: any) => t.title.trim().toLowerCase() === want.toLowerCase()) : [...tabs].sort((x: any, y: any) => x.order - y.order)[0];
      if (!tab) {
        tabs.push({title: want || 'Main', content: '', order: tabs.length});
        tab = tabs[tabs.length - 1];
      }
      tab.content = `${tab.content || ''}${html}`;
      await page.save();
      return {text: `Added to "${page.title}" (tab "${tab.title}").`, summary: page.title};
    },
  },
  {
    name: 'list_tasks',
    title: 'List tasks',
    description: 'List tasks. By default the open ones, soonest due first. Can filter by when they are due, by words, or by the project / vendor / person they are linked to.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {type: 'string', enum: ['open', 'done', 'all'], description: 'open (default), done (finished in the last 30 days) or all'},
        due: {type: 'string', enum: ['any', 'overdue', 'today', 'week'], description: 'Only tasks overdue, due today, or due in the next 7 days'},
        search: {type: 'string', description: 'Words in the title or notes'},
        page: {type: 'string', description: 'A project, vendor or person (name or id)'},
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
      const and: any[] = [{userEmail, isArchived: {$ne: true}, isTemplate: {$ne: true}}];
      if (status === 'open') and.push(taskIsOpen);
      if (status === 'done') and.push({$or: [{isCompleted: true}, {status: 'done'}]}, {$or: [{completedAt: {$gte: new Date(Date.now() - 30 * 864e5)}}, {completedAt: null, updatedAt: {$gte: new Date(Date.now() - 30 * 864e5)}}]});
      const today = new Date();
      const endOfToday = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate(), 23, 59, 59));
      const startOfToday = new Date(endOfToday.getTime() - 864e5 + 1000);
      if (due === 'overdue') and.push({dueDate: {$lt: startOfToday}});
      if (due === 'today') and.push({dueDate: {$gte: startOfToday, $lte: endOfToday}});
      if (due === 'week') and.push({dueDate: {$lte: new Date(endOfToday.getTime() + 7 * 864e5)}});
      const search = str(a, 'search', {max: 200});
      if (search) {
        const rx = {$regex: escapeRegex(search), $options: 'i'};
        and.push({$or: [{title: rx}, {notes: rx}, {tags: rx}]});
      }
      let pageName = '';
      if (str(a, 'page')) {
        const p = pick(await profilePages(userEmail), str(a, 'page'), 'project, vendor or person');
        pageName = p.name;
        and.push({$or: [{vendorSectionId: p._id}, {alsoLinkedTo: p._id}]});
      }
      const tasks: any[] = await ToDo.find({$and: and})
        .select('title dueDate priority status isCompleted completedAt vendorSectionId assignedTo notes subtasks')
        .populate({path: 'vendorSectionId', select: 'name', match: {userEmail}})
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
          const bits = [
            t.dueDate ? `due ${shortDate(t.dueDate)}` : 'no due date',
            t.priority && t.priority !== 'None' ? `${t.priority} priority` : '',
            t.vendorSectionId?.name || '',
            t.assignedTo?.name ? `assigned to ${t.assignedTo.name}` : '',
            t.isCompleted || t.status === 'done' ? `done${t.completedAt ? ` ${shortDate(t.completedAt)}` : ''}` : '',
            t.subtasks?.length ? `${t.subtasks.filter((s: any) => s.isCompleted).length}/${t.subtasks.length} steps done` : '',
          ].filter(Boolean);
          return `- ${t.title} — ${bits.join(', ')} — id ${t._id}`;
        })
        .join('\n');
      return {text: `${text}${tasks.length > shown.length ? `\n\n(${tasks.length - shown.length} more not shown)` : ''}`, summary: `${shown.length} tasks`};
    },
  },
  {
    name: 'create_task',
    title: 'Create a task',
    description: 'Add a task to the task list, optionally with a due date, priority, notes, and the project / vendor / person it belongs to.',
    inputSchema: {
      type: 'object',
      properties: {
        title: {type: 'string', description: 'What needs doing'},
        notes: {type: 'string', description: 'Optional details'},
        due_date: {type: 'string', description: 'Optional due date as YYYY-MM-DD'},
        priority: {type: 'string', enum: ['High', 'Medium', 'Low', 'None']},
        page: {type: 'string', description: 'Optional project, vendor or person (name or id)'},
      },
      required: ['title'],
      additionalProperties: false,
    },
    annotations: {readOnlyHint: false, destructiveHint: false},
    async run(a, userEmail) {
      await dbConnect();
      const title = str(a, 'title', {required: true, max: 300});
      const dueRaw = str(a, 'due_date', {max: 10});
      if (dueRaw && !/^\d{4}-\d{2}-\d{2}$/.test(dueRaw)) throw new ToolError('"due_date" must look like 2027-01-31.');
      const dueDate = dueRaw ? new Date(`${dueRaw}T17:00:00Z`) : null;
      if (dueDate && isNaN(dueDate.getTime())) throw new ToolError('"due_date" is not a real date.');
      const priority = ['High', 'Medium', 'Low', 'None'].includes(str(a, 'priority')) ? str(a, 'priority') : 'None';
      const page = str(a, 'page') ? pick(await profilePages(userEmail), str(a, 'page'), 'project, vendor or person') : null;
      const task = await ToDo.create({
        userEmail,
        title,
        notes: str(a, 'notes', {max: 20000}),
        dueDate,
        priority,
        status: 'todo',
        vendorSectionId: page?._id || null,
        aiGenerated: true,
        aiContext: 'Created from Claude',
      });
      if (page) await logActivity(userEmail, page._id, {type: 'task', action: 'created', label: 'Task created', title, refId: String(task._id)}, {knownProject: true});
      return {text: `Created task "${title}"${dueDate ? `, due ${shortDate(dueDate)}` : ''}${page ? ` for ${page.name}` : ''} (id ${task._id}).`, summary: title};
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
  {
    name: 'search_bookmarks',
    title: 'Search bookmarks',
    description: 'Find saved bookmarks (links, pictures, files) by words in their name, link, description, notes or tags.',
    inputSchema: {
      type: 'object',
      properties: {query: {type: 'string', description: 'Words to look for (leave out to list the newest)'}, limit: {type: 'number', description: 'Most results (default 20, max 50)'}},
      additionalProperties: false,
    },
    annotations: {readOnlyHint: true},
    async run(a, userEmail) {
      const query = str(a, 'query', {max: 200});
      const limit = num(a, 'limit', 20, 1, 50);
      const filter: any = {userEmail};
      if (query) {
        const rx = {$regex: escapeRegex(query), $options: 'i'};
        filter.$or = [{title: rx}, {url: rx}, {description: rx}, {notes: rx}, {tags: rx}, {category: rx}];
      }
      const list = await (await bookmarksCol())
        .find(filter, {projection: {title: 1, url: 1, description: 1, category: 1, tags: 1, kind: 1, attachments: 1}})
        .sort({_id: -1})
        .limit(limit)
        .toArray();
      if (!list.length) return {text: query ? `No bookmarks match "${query}".` : 'No bookmarks yet.', summary: `"${query}": 0`};
      const text = list
        .map(b => {
          const what = b.kind === 'image' ? 'picture' : b.url ? b.url : `file: ${b.attachments?.[0]?.name || 'document'}`;
          return `- **${b.title}** — ${what} — collection ${b.category}${b.tags?.length ? ` — #${b.tags.join(' #')}` : ''}${b.description ? `\n  ${String(b.description).slice(0, 200)}` : ''}`;
        })
        .join('\n');
      return {text, summary: `"${query}": ${list.length}`};
    },
  },
  {
    name: 'save_bookmark',
    title: 'Save a bookmark',
    description:
      'Save a web link to Bookmarks. The page’s own title, summary and picture are read automatically. Optionally put it in a collection and/or on a project, vendor or person page.',
    inputSchema: {
      type: 'object',
      properties: {
        url: {type: 'string', description: 'The web address'},
        title: {type: 'string', description: 'Optional name (otherwise the page’s title)'},
        description: {type: 'string', description: 'Optional description'},
        collection: {type: 'string', description: 'Optional collection name (default "Unsorted")'},
        page: {type: 'string', description: 'Optional project, vendor or person (name or id) to save it to'},
        tags: {type: 'array', items: {type: 'string'}, description: 'Optional tags'},
      },
      required: ['url'],
      additionalProperties: false,
    },
    annotations: {readOnlyHint: false, destructiveHint: false, openWorldHint: true},
    async run(a, userEmail) {
      await dbConnect();
      const raw = str(a, 'url', {required: true, max: 2000});
      const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      try {
        new URL(url);
      } catch {
        throw new ToolError('That is not a web address.');
      }
      const col = await bookmarksCol();
      const existing = await col.find({userEmail, url: {$regex: escapeRegex(new URL(url).hostname.replace(/^www\./, '')), $options: 'i'}}, {projection: {url: 1, title: 1}}).toArray();
      const dupe = existing.find(b => linkKey(b.url) === linkKey(url));
      if (dupe) return {text: `Already saved as "${dupe.title}".`, summary: `${url} (already saved)`};
      const page = str(a, 'page') ? pick(await profilePages(userEmail), str(a, 'page'), 'project, vendor or person') : null;
      const meta = await readLinkPreview(url);
      const category = (str(a, 'collection', {max: 80}) || (page ? pageCollection(page.kind) : 'Unsorted')).slice(0, 80);
      const title = (str(a, 'title', {max: 300}) || meta.title || new URL(url).hostname.replace(/^www\./, '')).slice(0, 300);
      const doc = {
        userEmail,
        title,
        url: meta.url || url,
        category,
        description: str(a, 'description', {max: 2000}) || meta.description || '',
        notes: '',
        tags: cleanTags(a.tags),
        path: [category],
        favorite: false,
        attachments: [],
        openCount: 0,
        added_timestamp: Math.floor(Date.now() / 1000).toString(),
        icon: faviconFor(url),
        cover: meta.image || '',
        siteName: meta.siteName || '',
        sectionId: page ? String(page._id) : null,
      };
      await col.insertOne(doc);
      return {text: `Saved "${title}" to ${category}${page ? ` on ${page.name}` : ''}.`, summary: title};
    },
  },
  {
    name: 'find_contacts',
    title: 'Find contacts',
    description: 'Look up people in Contacts by name, company, email or notes.',
    inputSchema: {
      type: 'object',
      properties: {query: {type: 'string', description: 'Name, company, email or other words'}, limit: {type: 'number', description: 'Most results (default 15, max 40)'}},
      required: ['query'],
      additionalProperties: false,
    },
    annotations: {readOnlyHint: true},
    async run(a, userEmail) {
      await dbConnect();
      const query = str(a, 'query', {required: true, max: 200});
      const rx = {$regex: escapeRegex(query), $options: 'i'};
      const list: any[] = await Contact.find({userEmail, $or: [{name: rx}, {company: rx}, {email: rx}, {notes: rx}, {department: rx}]})
        .select('name company email phone position department type notes')
        .limit(num(a, 'limit', 15, 1, 40))
        .lean();
      if (!list.length) return {text: `No contacts match "${query}".`, summary: `"${query}": 0`};
      const text = list
        .map(c => `- **${c.name}** — ${[c.position, c.company, c.department, c.type].filter(Boolean).join(', ')}${c.email ? ` — ${c.email}` : ''}${c.phone ? ` — ${c.phone}` : ''}${c.notes ? `\n  ${String(c.notes).slice(0, 200)}` : ''}`)
        .join('\n');
      return {text, summary: `"${query}": ${list.length}`};
    },
  },
];
