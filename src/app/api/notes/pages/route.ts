/* eslint-disable simple-import-sort/imports */
/* eslint-disable @typescript-eslint/no-explicit-any */
import {getServerSession} from 'next-auth';
import {NextResponse} from 'next/server';

import dbConnect from '@/lib/dbConnect';
import {logActivity} from '@/lib/projectActivity';
import NoteCategory from '@/models/NoteCategory'; // Ensure registration
import NotePage from '@/models/NotePage';
import NoteSection from '@/models/NoteSection'; // Ensure registration
import {statusFor} from '@/lib/apiError';
import {authOptions} from '@/lib/auth';
import {inNotebook, inSection, LIST_FIELDS, listPages, nextPlace, summarizePage} from '@/lib/notes/lists';
import {ensureSearchText, literalPattern, saveSearchText} from '@/lib/notes/searchText';

export const dynamic = 'force-dynamic';

/**
 * One condition of an "either … or …" search: `field` is one of these ids. Left out when there are none: the live
 * database (Oracle's MongoDB API) ignores every condition that comes after an empty list.
 */
const anyOf = (field: string, ids: unknown[]) => (ids.length ? [{[field]: {$in: ids}}] : []);

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  const userEmail = session.user.email;
  await dbConnect();

  // Ensure models are registered to avoid MissingSchemaError during population
  void NoteSection.modelName;
  void NoteCategory.modelName;

  const {searchParams} = new URL(request.url);
  const sectionId = searchParams.get('sectionId');
  const categoryId = searchParams.get('categoryId');
  const isFlagged = searchParams.get('isFlagged') === 'true';
  const isImportant = searchParams.get('isImportant') === 'true';
  const search = searchParams.get('search');
  const searchPageTitlesOnly = searchParams.get('searchPageTitlesOnly') === 'true';
  const searchSectionNamesOnly = searchParams.get('searchSectionNamesOnly') === 'true';
  // summary=1: lists only need titles, details and the words, not each note's full HTML (pasted pictures make it huge)
  // summary=titles: titles and details only (search results, flagged lists)
  const summaryParam = searchParams.get('summary');
  const summary = summaryParam === '1' || summaryParam === 'titles';

  try {
    let query: Record<string, unknown> = {userEmail};
    if (search) {
      // What was typed is matched as plain text (a stray "(" or "*" used to break search)
      const searchRegex = literalPattern(search);
      const specificSearch = searchPageTitlesOnly || searchSectionNamesOnly;

      if (specificSearch) {
        let results: any[] = [];

        if (searchPageTitlesOnly) {
          const titleQuery = () =>
            NotePage.find({title: searchRegex, userEmail}).sort({order: 1}).populate({
              path: 'sectionId',
              select: 'categoryId name',
              match: {userEmail},
            });
          let pages: any[] | null = null;
          if (summary) {
            try {
              pages = (await titleQuery().select(LIST_FIELDS)).map(p => summarizePage(p.toObject()));
            } catch (projectionError) {
              console.error('Pages: title search projection failed, loading whole pages:', projectionError);
            }
          }
          if (!pages) pages = (await titleQuery()).map(p => (summary ? summarizePage(p.toObject()) : p.toObject()));
          results = [...results, ...pages.map(p => ({...p, type: 'page'}))];
        }

        if (searchSectionNamesOnly) {
          // Search Sections
          const sections = await NoteSection.find({name: searchRegex, userEmail}).populate({path: 'categoryId', match: {userEmail}});
          results = [
            ...results,
            ...sections.map(s => ({
              ...s.toObject(),
              type: 'section',
              title: `[Section] ${s.name}`, // Explicit label
              sectionId: {name: s.name, categoryId: s.categoryId}, // Mock sectionId for UI display
            })),
          ];

          // Search Categories (Notebooks)
          const categories = await NoteCategory.find({name: searchRegex, userEmail});

          // Return Categories as "Sections" for UI consistency
          results = [
            ...results,
            ...categories.map(c => ({
              ...c.toObject(),
              type: 'section',
              title: `[Notebook] ${c.name}`, // Explicit label
              sectionId: {name: 'Notebook', categoryId: c._id},
            })),
          ];
        }

        // Remove duplicates by ID and sort
        const seen = new Set();
        const uniqueResults = results.filter(item => {
          const id = item._id.toString();
          if (seen.has(id)) return false;
          seen.add(id);
          return true;
        });

        return NextResponse.json({success: true, data: uniqueResults});
      } else {
        // Standard Search: Title OR Hierarchy (Category/Section) OR Content
        try {
          await ensureSearchText(userEmail);
        } catch (textError) {
          console.error('Pages: could not prepare search text:', textError);
        }
        const matchedCategories = await NoteCategory.find({name: searchRegex, userEmail}).select('_id');
        const matchedCategoryIds = matchedCategories.map(c => c._id);

        const matchedSections = await NoteSection.find({
          $and: [{userEmail}, {$or: [{name: searchRegex}, ...anyOf('categoryId', matchedCategoryIds)]}],
        }).select('_id');
        const matchedSectionIds = matchedSections.map(s => s._id);

        query.$or = [
          {title: searchRegex},
          ...anyOf('sectionId', matchedSectionIds),
          ...anyOf('categoryId', matchedCategoryIds), // category-level (sectionless) pages
          {'tabs.title': searchRegex},
          // The words of each note, kept up to date on save, instead of scanning every note
          // body with its pasted pictures
          {searchText: searchRegex},
        ];
      }
    } else if (isFlagged) {
      query.$or = [{isFlagged: true}, {'tabs.isFlagged': true}];
    } else if (isImportant) {
      query.$or = [{isImportant: true}, {'tabs.isImportant': true}];
    } else if (sectionId) {
      query = inSection(userEmail, sectionId);
    } else if (categoryId) {
      // Pages living directly under a category (no section)
      query = inNotebook(userEmail, categoryId);
    }

    const data = await listPages(userEmail, query, summaryParam === '1' ? 'text' : summary ? 'titles' : null);
    return NextResponse.json({success: true, data});
  } catch (error) {
    console.error('API Error:', error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json({success: false, error: errorMessage}, {status: statusFor(error)});
  }
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session || !session.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  await dbConnect();
  try {
    const body = await request.json();
    // A page can be created inside a section OR directly under a category
    const scope = body.sectionId
      ? {sectionId: body.sectionId}
      : {categoryId: body.categoryId, sectionId: null};
    const page = await NotePage.create({
      ...body,
      sectionId: body.sectionId || null,
      categoryId: body.sectionId ? null : body.categoryId || null,
      userEmail: session.user.email,
      order: await nextPlace(NotePage, {userEmail: session.user.email, ...scope}),
      image: body.image || null,
    });
    await saveSearchText(page);
    // Project/vendor history: notes and meeting notes added
    if (page.sectionId) {
      const meeting = /^(project|vendor) meeting\b/i.test(page.title);
      await logActivity(session.user.email, page.sectionId, {
        type: 'note',
        action: meeting ? 'meeting' : 'created',
        label: meeting ? 'Meeting note added' : 'Note added',
        title: page.title,
        refId: String(page._id),
      });
    }
    return NextResponse.json({success: true, data: page}, {status: 201});
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json({success: false, error: errorMessage}, {status: statusFor(error)});
  }
}
