import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';

import {statusFor} from '@/lib/apiError';
import {authOptions} from '@/lib/auth';
import dbConnect from '@/lib/dbConnect';
import {findNote, inNotebook, inSection, nextPlace, summarizePage} from '@/lib/notes/lists';
import {saveSearchText} from '@/lib/notes/searchText';
import NotePage from '@/models/NotePage';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, {params}: {params: {id: string}}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  await dbConnect();
  try {
    const page = await findNote(session.user.email, params.id);
    if (!page) {
      return NextResponse.json({success: false, error: 'Page not found'}, {status: 404});
    }
    return NextResponse.json({success: true, data: page});
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json({success: false, error: errorMessage}, {status: statusFor(error)});
  }
}

export async function PUT(request: Request, {params}: {params: {id: string}}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  await dbConnect();
  try {
    const body = await request.json();
    // A page always stays with its owner (and a request can't carry database commands)
    for (const key of Object.keys(body)) if (key === 'userEmail' || key.startsWith('$')) delete body[key];
    // Normalize move semantics: a page belongs to EITHER a section OR a category root
    if (body.sectionId) {
      body.categoryId = null;
    } else if (body.categoryId) {
      body.sectionId = null;
    }
    const page = await NotePage.findOneAndUpdate({_id: params.id, userEmail: session.user.email}, body, {
      new: true,
      runValidators: true,
    });
    if (!page) {
      return NextResponse.json({success: false, error: 'Page not found'}, {status: 404});
    }
    if (body.tabs !== undefined || body.content !== undefined) await saveSearchText(page);
    return NextResponse.json({success: true, data: page});
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json({success: false, error: errorMessage}, {status: statusFor(error)});
  }
}

// What a small change may touch
const PATCH_FIELDS = [
  'title',
  'color',
  'icon',
  'image',
  'description',
  'isPinned',
  'isStarred',
  'isInactive',
  'isFlagged',
  'isImportant',
  'parentPageId',
  'sectionId',
  'categoryId',
  'noteClass',
  'noteClasses',
  'noteDate',
  'relatedDocumentId',
] as const;
const stamp = (value: unknown) => (value ? new Date(value as string).getTime() : 0);

/**
 * Small changes. Like PUT, except that:
 * - the answer leaves the note's text out;
 * - a tab sent without `content` keeps the text it has, so a save carries only what changed;
 * - with `baseUpdatedAt`, a save made from an old copy is refused (409, with the current note)
 *   instead of overwriting an edit made on another device;
 * - a change without tabs answers with `previousUpdatedAt`, so an editor that has that copy can
 *   carry on from the new one.
 */
export async function PATCH(request: Request, {params}: {params: {id: string}}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  await dbConnect();
  const userEmail = session.user.email;
  const mine = {_id: params.id, userEmail};
  const notFound = () => NextResponse.json({success: false, error: 'Page not found'}, {status: 404});
  const changedElsewhere = (current: unknown) =>
    NextResponse.json({success: false, conflict: true, error: 'This note was changed on another device.', data: current}, {status: 409});
  try {
    const {baseUpdatedAt, tabs, ...body} = await request.json();
    const changes: Record<string, unknown> = {};
    for (const field of PATCH_FIELDS) if (body[field] !== undefined) changes[field] = body[field];
    // A page belongs to EITHER a section OR a notebook
    if (changes.sectionId) changes.categoryId = null;
    else if (changes.categoryId) changes.sectionId = null;
    // A moved page goes to the end of its new list
    const home = changes.sectionId ? inSection(userEmail, String(changes.sectionId)) : changes.categoryId ? inNotebook(userEmail, String(changes.categoryId)) : null;
    if (home) changes.order = await nextPlace(NotePage, home);
    if (!Array.isArray(tabs)) {
      // The copy it changed comes back in the same step, so the sender knows nothing happened in between
      const updatedAt = new Date();
      const page = await NotePage.findOneAndUpdate(mine, {$set: {...changes, updatedAt}}, {new: false, runValidators: true, timestamps: false});
      if (!page) return notFound();
      const previousUpdatedAt = page.updatedAt;
      page.set({...changes, updatedAt});
      return NextResponse.json({success: true, data: {...summarizePage(page.toObject()), previousUpdatedAt}});
    }

    const current = await NotePage.findOne(mine);
    if (!current) return notFound();
    if (baseUpdatedAt && stamp(baseUpdatedAt) !== stamp(current.updatedAt)) return changedElsewhere(current);
    const stored = new Map((current.tabs || []).map(tab => [String(tab._id), tab.content || '']));
    // Text left out for a tab that isn't here any more: the sender has an old copy
    if (tabs.some(tab => typeof tab?.content !== 'string' && !stored.has(String(tab?._id)))) return changedElsewhere(current);
    changes.tabs = tabs.map(tab => ({...tab, content: typeof tab.content === 'string' ? tab.content : stored.get(String(tab._id))}));

    // Only if nobody saved it since it was read a moment ago
    const options = {new: true, runValidators: true};
    let page = await NotePage.findOneAndUpdate(current.updatedAt ? {...mine, updatedAt: current.updatedAt} : mine, {$set: changes}, options);
    if (!page) {
      const latest = await NotePage.findOne(mine);
      if (!latest) return notFound();
      if (stamp(latest.updatedAt) !== stamp(current.updatedAt)) return changedElsewhere(latest);
      // Nothing changed after all (the database couldn't match the exact time)
      page = await NotePage.findOneAndUpdate(mine, {$set: changes}, options);
      if (!page) return notFound();
    }
    await saveSearchText(page);
    return NextResponse.json({success: true, data: summarizePage(page.toObject())});
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json({success: false, error: errorMessage}, {status: statusFor(error)});
  }
}

export async function DELETE(_request: Request, {params}: {params: {id: string}}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  await dbConnect();
  try {
    const page = await NotePage.findOneAndDelete({_id: params.id, userEmail: session.user.email});
    if (!page) {
      return NextResponse.json({success: false, error: 'Page not found'}, {status: 404});
    }
    return NextResponse.json({success: true, data: {}});
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json({success: false, error: errorMessage}, {status: statusFor(error)});
  }
}
