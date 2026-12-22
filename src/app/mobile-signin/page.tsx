/* eslint-disable react-memo/require-memo, react-memo/require-usememo, react/jsx-sort-props */
'use client';

import {signIn} from 'next-auth/react';
import React, {useEffect, useState} from 'react';

export default function MobileSignInPage() {
  const [started, setStarted] = useState(false);

  const launchGoogle = () => {
    const params = new URLSearchParams(window.location.search);
    const to = params.get('to') || '/tasks';
    const safeTo = to.startsWith('/') && !to.startsWith('//') ? to : '/tasks';
    const back = new URLSearchParams({to: safeTo});
    // Hand the app choice and PKCE challenge back to the bridge after Google sign-in
    const app = params.get('app');
    const challenge = params.get('challenge');
    if (app) back.set('app', app);
    if (challenge) back.set('challenge', challenge);
    void signIn('google', {callbackUrl: `/api/mobile-auth/bridge?${back.toString()}`});
  };

  useEffect(() => {
    if (started) return;
    setStarted(true);
    const t = setTimeout(launchGoogle, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-5 text-white">
      <div className="w-full max-w-sm rounded-3xl border border-slate-800 bg-slate-900 p-7 text-center shadow-2xl">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-2xl font-extrabold shadow-lg">
          ✓
        </div>
        <h1 className="text-xl font-bold tracking-tight">Notes &amp; Tasks</h1>
        <p className="mt-2 text-sm text-slate-400">Connecting your Google account to the Android app…</p>
        <button
          className="mt-6 flex w-full items-center justify-center gap-2.5 rounded-xl bg-white px-4 py-3 text-sm font-bold text-slate-900 shadow-sm transition hover:bg-slate-100"
          onClick={launchGoogle}
          type="button">
          <img alt="Google" className="h-5 w-5" src="https://www.svgrepo.com/show/475656/google-color.svg" />
          Continue with Google
        </button>
      </div>
    </div>
  );
}
