'use client';

import {usePathname, useSearchParams} from 'next/navigation';
import type {Session} from 'next-auth';
import {SessionProvider} from 'next-auth/react';
import {Suspense,useEffect} from 'react';

function LogVisitTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    const url = pathname + (searchParams?.toString() ? `?${searchParams.toString()}` : '');

    const logVisit = async (path: string) => {
      try {
        await fetch('/api/sys-pulse', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({path}),
        });
      } catch (e) {
        console.error('Analytics Error', e);
      }
    };

    if (pathname !== null) {
      logVisit(url);
    }
  }, [pathname, searchParams]);

  return null;
}

/**
 * `session` is the sign-in the server already checked for this page, so screens don't wait
 * for the browser to ask again. Switching back to the tab doesn't re-ask either.
 */
export function Providers({children, session}: {children: React.ReactNode; session: Session | null}) {
  return (
    <SessionProvider refetchOnWindowFocus={false} session={session}>
      <Suspense fallback={null}>
        <LogVisitTracker />
      </Suspense>
      {children}
    </SessionProvider>
  );
}
