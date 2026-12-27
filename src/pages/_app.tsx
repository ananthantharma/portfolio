import 'tailwindcss/tailwind.css';
import '../globalStyles.scss';

import type {AppProps} from 'next/app';
import {Outfit} from 'next/font/google';
import {useRouter} from 'next/router';
import {SessionProvider} from 'next-auth/react';
import {memo, useEffect} from 'react';

// Outfit is downloaded once at build time and served from this site, so pages don't wait on
// Google's font servers or swap fonts after loading. Tailwind's sans font reads --font-outfit
// (pages without it, under src/app, keep their current fonts).
const outfit = Outfit({subsets: ['latin'], weight: ['300', '400', '500', '600', '700', '800'], display: 'swap'});

const MyApp = memo(({Component, pageProps: {session, ...pageProps}}: AppProps): JSX.Element => {
  const router = useRouter();

  useEffect(() => {
    const logVisit = async (url: string) => {
      try {
        await fetch('/api/sys-pulse', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({path: url}),
        });
      } catch (e) {
        console.error('Analytics Error', e);
      }
    };

    // Log initial load
    if (typeof window !== 'undefined') {
      logVisit(window.location.pathname + window.location.search);
    }

    const handleRouteChange = (url: string) => {
      logVisit(url);
    };

    router.events.on('routeChangeComplete', handleRouteChange);
    return () => {
      router.events.off('routeChangeComplete', handleRouteChange);
    };
  }, [router.events]);

  return (
    <SessionProvider session={session}>
      <style global jsx>{`
        :root {
          --font-outfit: ${outfit.style.fontFamily};
        }
      `}</style>
      <Component {...pageProps} />
    </SessionProvider>
  );
});

export default MyApp;
