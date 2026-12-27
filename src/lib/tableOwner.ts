import type {Session} from 'next-auth';

/**
 * Which tables a person may see: their own, plus (for the household's trusted
 * accounts only) tables saved before owners were recorded.
 */
export function tableScope(session: Session): Record<string, unknown> {
  const email = (session.user?.email || '').toLowerCase();
  if (session.user?.isTrusted) return {$or: [{userEmail: email}, {userEmail: null}]};
  return {userEmail: email};
}
