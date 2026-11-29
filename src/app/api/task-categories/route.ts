import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';

import {DEFAULT_CATEGORIES} from '@/components/Tasks/types';
import {authOptions} from '@/lib/auth';
import dbConnect from '@/lib/dbConnect';
import TaskCategorySettings from '@/models/TaskCategorySettings';
import ToDo from '@/models/ToDo';

export const dynamic = 'force-dynamic';

type Item = {key: string; label: string; short: string; color: string};
const shape = (items: Item[]) => items.map(({key, label, short, color}) => ({key, label, short: short || label, color}));

// GET: your categories in order (the four built-in ones until you change them)
export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) return NextResponse.json({success: false, error: 'Unauthorized'}, {status: 401});
    await dbConnect();
    const saved = await TaskCategorySettings.findOne({userEmail: session.user.email}).lean();
    return NextResponse.json({success: true, data: shape(saved?.items?.length ? saved.items : DEFAULT_CATEGORIES)});
  } catch (error) {
    console.error('Error loading task categories:', error);
    return NextResponse.json({success: false, error: 'Could not load categories'}, {status: 500});
  }
}

/**
 * PUT: save the whole list. `remove: {key, moveTo}` deletes a category and moves its tasks to another one
 * (tasks without a category count as Work, so they move too when Work is deleted).
 */
export async function PUT(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) return NextResponse.json({success: false, error: 'Unauthorized'}, {status: 401});
    const userEmail = session.user.email;
    const body = (await req.json()) as {items?: unknown; remove?: {key?: unknown; moveTo?: unknown}};
    if (!Array.isArray(body.items)) return NextResponse.json({success: false, error: 'Nothing to save.'}, {status: 400});
    const items: Item[] = [];
    const seen = new Set<string>();
    for (const raw of body.items as Record<string, unknown>[]) {
      const key = typeof raw?.key === 'string' ? raw.key.trim().slice(0, 40) : '';
      const label = typeof raw?.label === 'string' ? raw.label.trim().slice(0, 40) : '';
      const short = typeof raw?.short === 'string' ? raw.short.trim().slice(0, 40) : '';
      const color = typeof raw?.color === 'string' && /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : '#64748b';
      if (!key || !/^[a-z0-9-]+$/i.test(key) || key === 'follow-up' || seen.has(key)) {
        return NextResponse.json({success: false, error: 'A category is not valid. Reload and try again.'}, {status: 400});
      }
      if (!label) return NextResponse.json({success: false, error: 'Every category needs a name.'}, {status: 400});
      seen.add(key);
      items.push({key, label, short: short || label, color});
    }
    if (!items.length) return NextResponse.json({success: false, error: 'Keep at least one category.'}, {status: 400});
    if (items.length > 12) return NextResponse.json({success: false, error: 'You can have up to 12 categories.'}, {status: 400});
    const names = new Set<string>();
    for (const i of items) {
      const n = i.label.toLowerCase();
      if (names.has(n)) return NextResponse.json({success: false, error: `There's already a category called “${i.label}”.`}, {status: 400});
      names.add(n);
    }

    await dbConnect();
    const removeKey = typeof body.remove?.key === 'string' ? body.remove.key : '';
    const moveTo = typeof body.remove?.moveTo === 'string' ? body.remove.moveTo : '';
    if (removeKey) {
      if (seen.has(removeKey)) return NextResponse.json({success: false, error: 'That category is still in the list.'}, {status: 400});
      if (!seen.has(moveTo)) return NextResponse.json({success: false, error: 'Choose where its tasks should go.'}, {status: 400});
      // Tasks saved without a category (or in the old "follow-up" one) count as Work
      const match = removeKey === 'work' ? {$in: [removeKey, null, 'follow-up']} : removeKey;
      await ToDo.updateMany({userEmail, bucket: match}, {$set: {bucket: moveTo}});
    }
    await TaskCategorySettings.updateOne({userEmail}, {$set: {items}}, {upsert: true});
    return NextResponse.json({success: true, data: shape(items)});
  } catch (error) {
    console.error('Error saving task categories:', error);
    return NextResponse.json({success: false, error: 'Could not save categories'}, {status: 500});
  }
}
