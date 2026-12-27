'use client';

import {usePathname, useSearchParams} from 'next/navigation';
import {SessionProvider} from 'next-auth/react';
import {Suspense,useEffect} from 'react';

function LogVisitTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const query = searchParams?.toString();
  // A string, so moving between notes (which only changes the part after #) isn't a new visit
  const url = pathname === null ? null : pathname + (query ? `?${query}` : '');

  useEffect(() => {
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

    if (url !== null) {
      logVisit(url);
    }
  }, [url]);

  return null;
}

/** Switching back to the tab doesn't re-ask the server who is signed in (each ask reads the database). */
export function Providers({children}: {children: React.ReactNode}) {
  return (
    <SessionProvider refetchOnWindowFocus={false}>
      <Suspense fallback={null}>
        <LogVisitTracker />
      </Suspense>
      {children}
    </SessionProvider>
  );
}
