/* eslint-disable @typescript-eslint/no-explicit-any */
// What an AI app (Claude, Gemini) can do in your workspace through /api/mcp. Everything is limited to the
// signed-in owner of the token, and nothing here deletes anything.

import {cleanTags, faviconFor} from '@/lib/bookmarkFields';
import dbConnect from '@/lib/dbConnect';
import {readLinkPreview} from '@/lib/linkPreview';
import {getClientPromise} from '@/lib/mongodb';
import {nextPlace} from '@/lib/notes/lists';
import {saveSearchText} from '@/lib/notes/searchText';
import {logActivity} from '@/lib/projectActivity';
import Contact from '@/models/Contact';
import NoteCategory from '@/models/NoteCategory';
import NotePage from '@/models/NotePage';
import NoteSection from '@/models/NoteSection';

import {GREETING_TOOLS} from './greetingTools';
import {idOf, KIND_LABEL, num, pick, profilePages, str, type Tool, ToolError} from './helpers';
import {TASK_TOOLS} from './taskTools';
import {escapeRegex, htmlToText, markdownToHtml, shortDate, snippetAround} from './text';

export {ToolError};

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
      const order = await nextPlace(NotePage, {userEmail, ...scope});
      const page = await NotePage.create({
        userEmail,
        title,
        tabs: [{title: str(a, 'tab_title', {max: 60}) || 'Main', content: html, order: 0}],
        sectionId: section?._id || null,
        categoryId: section ? null : book._id,
        order,
        noteDate: new Date(),
      });
      await saveSearchText(page);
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
      await saveSearchText(page);
      return {text: `Added to "${page.title}" (tab "${tab.title}").`, summary: page.title};
    },
  },
  ...TASK_TOOLS,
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
  ...GREETING_TOOLS,
];
