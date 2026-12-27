import {createHash} from 'crypto';
import type {Session} from 'next-auth';

/**
 * Files attached to AI chats live in an Oracle Object Storage bucket, reached
 * through a pre-authenticated request (PAR) URL. The PAR is a secret: it stays
 * on the server and is handed only to signed-in accounts allowed to use AI.
 *
 * Set ORACLE_BUCKET_PAR to a new PAR and revoke the old one: the fallback below
 * was published in this public repository's history.
 */
const LEGACY_PAR =
  'https://objectstorage.ca-toronto-1.oraclecloud.com/p/QLAWx8wCq1Wb3kBchcG9RCcy3TcngoiuartQbdYovOIXVvYxNVvBGtWE09o29MvG/n/yzo9jkinnwr6/b/bucket-20260103-1212/o/';

export function bucketBase(): string {
  const par = (process.env.ORACLE_BUCKET_PAR || LEGACY_PAR).trim();
  return par.endsWith('/') ? par : par + '/';
}

/** Same bucket whatever the PAR token: `/n/<namespace>/b/<bucket>/o/`. */
const BUCKET_PATH = /\/n\/[^/]+\/b\/[^/]+\/o\//;

const userPrefix = (email: string) => 'chat/' + createHash('sha256').update(email.toLowerCase()).digest('hex').slice(0, 16) + '/';

export function newObjectName(email: string, fileName: string): string {
  const safe = fileName.replace(/[^a-zA-Z0-9.-]/g, '_').slice(-120) || 'file';
  return `${userPrefix(email)}${Date.now()}-${safe}`;
}

/** How a chat refers to an uploaded file (stored with the chat, sent back with later messages). */
export const fileRef = (objectName: string) => '/api/chat-files/' + objectName.split('/').map(encodeURIComponent).join('/');

/**
 * The bucket URL for a file a chat refers to, when this person may read it, else null.
 * Accepts this site's references and links saved by older versions (direct bucket links).
 * Nothing else is fetched: the server never follows an arbitrary address.
 */
export function readableUrl(ref: unknown, session: Session | null): string | null {
  if (typeof ref !== 'string' || !session?.user?.email) return null;
  let name: string | null = null;
  if (ref.startsWith('/api/chat-files/')) {
    name = ref.slice('/api/chat-files/'.length).split('/').map(decodeURIComponent).join('/');
  } else {
    try {
      const u = new URL(ref);
      const own = new URL(bucketBase());
      const m = u.pathname.match(BUCKET_PATH);
      const ownPath = own.pathname.match(BUCKET_PATH);
      if (u.protocol === 'https:' && u.host === own.host && m && ownPath && m[0] === ownPath[0]) {
        name = decodeURIComponent(u.pathname.slice(u.pathname.indexOf(m[0]) + m[0].length));
      }
    } catch {
      return null;
    }
  }
  if (!name || name.includes('..')) return null;
  const mine = name.startsWith(userPrefix(session.user.email));
  // Files from before per-person folders: only the household's trusted accounts
  const legacy = !name.startsWith('chat/') && !!session.user.isTrusted;
  if (!mine && !legacy) return null;
  return bucketBase() + name.split('/').map(encodeURIComponent).join('/');
}
