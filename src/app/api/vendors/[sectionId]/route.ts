import {NextResponse} from 'next/server';

import {statusFor} from '@/lib/apiError';
import {ActivityEntry, logActivity, profileKind} from '@/lib/projectActivity';
import {Refused, SAVED_LISTS, wholeList, withEntries} from '@/lib/vendorLists';
import {authorizeSection, isHttpUrl, loadProfile, toDateOrNull} from '@/lib/vendorProfileServer';
import Staff from '@/models/Staff';
import VendorFile from '@/models/VendorFile';
import VendorProfile, {IVendorProfile, PROJECT_HEALTH, VENDOR_STATUSES} from '@/models/VendorProfile';

export const dynamic = 'force-dynamic';

interface RouteParams {
  params: {sectionId: string};
}

function referencedFileIds(profile: Pick<IVendorProfile, 'orgChart' | 'documents'>): string[] {
  return [
    profile.orgChart?.imageFileId,
    profile.orgChart?.flowPngFileId,
    ...(profile.documents || []).map(doc => doc.fileId),
  ]
    .filter(Boolean)
    .map(id => String(id));
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PERSON_TEXT: Record<string, number> = {title: 120, company: 120, relationship: 40, phone: 60, location: 120, manager: 120, remember: 3000};

/** Applies the person fields that are present in the request (people pages). */
function applyPerson(profile: IVendorProfile, input: Record<string, unknown>) {
  const next: Record<string, unknown> = {...(profile.toObject().person || {})};
  for (const [field, max] of Object.entries(PERSON_TEXT)) {
    if (typeof input[field] === 'string') next[field] = (input[field] as string).trim().slice(0, max);
  }
  if (typeof input.email === 'string') {
    const email = input.email.trim().slice(0, 200);
    next.email = !email || EMAIL.test(email) ? email : next.email || '';
  }
  if (typeof input.linkedin === 'string') next.linkedin = isHttpUrl(input.linkedin) ? input.linkedin : '';
  if ('birthday' in input) next.birthday = toDateOrNull(input.birthday);
  if ('lastContactedAt' in input) next.lastContactedAt = toDateOrNull(input.lastContactedAt);
  if (typeof input.photo === 'string') {
    // Small JPEG headshots only (made in the browser at 256px)
    next.photo = /^data:image\/(jpeg|png|webp);base64,/.test(input.photo) && input.photo.length <= 300000 ? input.photo : '';
  }
  if ('checkInDays' in input) next.checkInDays = Math.max(0, Math.min(365, Math.round(Number(input.checkInDays) || 0)));
  profile.set('person', next);
}

const shortDate = (d?: Date | null) =>
  d ? new Date(d).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'}) : 'none';

export async function GET(_req: Request, {params}: RouteParams) {
  const auth = await authorizeSection(params.sectionId);
  if ('error' in auth) return auth.error;
  try {
    return NextResponse.json({success: true, data: await loadProfile(auth.userEmail, params.sectionId)});
  } catch (error) {
    console.error('Profile GET error:', error);
    return NextResponse.json({error: 'Failed to load'}, {status: 500});
  }
}

export async function PUT(req: Request, {params}: RouteParams) {
  const auth = await authorizeSection(params.sectionId);
  if ('error' in auth) return auth.error;
  const {userEmail} = auth;
  try {
    const body = await req.json();
    const existing = await VendorProfile.findOne({userEmail, sectionId: params.sectionId});
    const profile = existing || new VendorProfile({userEmail, sectionId: params.sectionId});
    const before = referencedFileIds(profile);
    const prev = {
      email: profile.person?.email || '',
      title: profile.person?.title || '',
      contacted: profile.person?.lastContactedAt || null,
      status: profile.status,
      health: profile.health,
      phase: profile.phase,
      targetDate: profile.targetDate,
      docs: new Map((profile.documents || []).map(d => [String(d._id), d.title])),
    };

    if (typeof body.summary === 'string') profile.summary = body.summary.slice(0, 400);
    if (VENDOR_STATUSES.includes(body.status)) profile.status = body.status;
    if (typeof body.website === 'string') profile.website = isHttpUrl(body.website) ? body.website : '';

    // Project header fields
    if (typeof body.phase === 'string') profile.phase = body.phase.trim().slice(0, 40);
    if (PROJECT_HEALTH.includes(body.health)) profile.health = body.health;
    if ('startDate' in body) profile.startDate = toDateOrNull(body.startDate);
    if ('targetDate' in body) profile.targetDate = toDateOrNull(body.targetDate);
    if (typeof body.owner === 'string') profile.owner = body.owner.trim().slice(0, 80);
    if (typeof body.currentFocus === 'string') profile.currentFocus = body.currentFocus.trim().slice(0, 240);
    if (body.brief && typeof body.brief.text === 'string') {
      profile.brief = {text: body.brief.text.trim().slice(0, 3000), source: 'manual', updatedAt: new Date()};
    }

    if (body.person && typeof body.person === 'object') applyPerson(profile, body.person);
    if (body.orgChart && typeof body.orgChart === 'object') {
      const oc = body.orgChart;
      const current = profile.orgChart || {view: 'image'};
      profile.orgChart = {
        view: oc.view === 'chart' || oc.view === 'image' ? oc.view : current.view,
        imageFileId: 'imageFileId' in oc ? oc.imageFileId || null : current.imageFileId,
        flowData: 'flowData' in oc ? oc.flowData || null : current.flowData,
        flowPngFileId: 'flowPngFileId' in oc ? oc.flowPngFileId || null : current.flowPngFileId,
        updatedAt: new Date(),
      };
    }

    // An entry of a list is added, changed or taken out by itself, so nothing that was saved elsewhere is
    // undone. A list sent as a whole replaces the one there is
    const now = profile.toObject() as unknown as Record<string, Record<string, unknown>[] | undefined>;
    for (const list of SAVED_LISTS) {
      const entries = {add: body.add?.[list], change: body.change?.[list], remove: body.remove?.[list]};
      if (Array.isArray(body[list])) profile.set(list, wholeList(list, body[list]));
      else if (entries.add || entries.change || entries.remove) profile.set(list, withEntries(list, now[list] || [], entries));
    }

    await profile.save();

    // Remove files this page no longer references (replaced org chart, deleted documents)
    const after = new Set(referencedFileIds(profile));
    const orphaned = before.filter(id => !after.has(id));
    if (orphaned.length) await VendorFile.deleteMany({_id: {$in: orphaned}, userEmail});

    // History for project and vendor pages: status, health, phase, target date, and documents
    const kind = await profileKind(userEmail, params.sectionId);
    if (kind) {
      const entries: ActivityEntry[] = [];
      const noun = kind === 'project' ? 'Project' : kind === 'people' ? 'Person' : 'Vendor';
      const contacted = profile.person?.lastContactedAt || null;
      if (kind === 'people' && contacted && String(contacted) !== String(prev.contacted || ''))
        entries.push({type: 'project', action: 'contact', label: 'Conversation logged', title: shortDate(contacted)});
      if (prev.status !== profile.status)
        entries.push({type: 'project', action: 'status', label: `${noun} status changed`, title: `${prev.status} → ${profile.status}`});
      if (prev.health !== profile.health)
        entries.push({type: 'project', action: 'health', label: 'Project health changed', title: `${prev.health} → ${profile.health}`});
      if ((prev.phase || '') !== (profile.phase || ''))
        entries.push({type: 'project', action: 'phase', label: 'Project phase changed', title: `${prev.phase || 'none'} → ${profile.phase || 'none'}`});
      if (String(prev.targetDate || '') !== String(profile.targetDate || ''))
        entries.push({type: 'project', action: 'target', label: 'Target date changed', title: `${shortDate(prev.targetDate)} → ${shortDate(profile.targetDate)}`});
      const now = new Set((profile.documents || []).map(d => String(d._id)));
      (profile.documents || []).forEach(d => {
        if (!prev.docs.has(String(d._id)))
          entries.push({type: 'document', action: 'added', label: 'Document added', title: d.title, refId: String(d._id)});
      });
      prev.docs.forEach((title, id) => {
        if (!now.has(id)) entries.push({type: 'document', action: 'removed', label: 'Document removed', title, refId: id});
      });
      await logActivity(userEmail, params.sectionId, entries, {knownProject: true});
    }

    // People: the person's email and role follow them into "Assigned to"
    if (kind === 'people' && (prev.email !== (profile.person?.email || '') || prev.title !== (profile.person?.title || ''))) {
      await Staff.updateOne(
        {userEmail, sectionId: params.sectionId},
        {$set: {email: profile.person?.email || '', role: (profile.person?.title || '').slice(0, 120)}},
      ).catch(error => console.error('Person: staff sync failed:', error));
    }

    return NextResponse.json({success: true, data: await loadProfile(userEmail, params.sectionId)});
  } catch (error) {
    if (error instanceof Refused) return NextResponse.json({error: error.message}, {status: error.status});
    console.error('Profile PUT error:', error);
    return NextResponse.json({error: 'It couldn’t be saved. Try again.'}, {status: statusFor(error)});
  }
}
