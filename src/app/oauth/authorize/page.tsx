/* eslint-disable react-memo/require-memo, react/jsx-sort-props */
import {headers} from 'next/headers';
import {redirect} from 'next/navigation';
import {getServerSession} from 'next-auth';

import {authOptions} from '@/lib/auth';
import {originOf, readAuthRequest, signApproval} from '@/lib/mcp/oauth';

export const dynamic = 'force-dynamic';
export const metadata = {title: 'Connect an app'};

type Search = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

function Card({children}: {children: React.ReactNode}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-stone-100 px-4 py-10 text-stone-900">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-sm ring-1 ring-stone-200">{children}</div>
    </main>
  );
}

/** OAuth approval screen: an AI app (Gemini, Claude…) asks to use your workspace through /api/mcp. */
export default async function AuthorizePage({searchParams}: {searchParams: Search}) {
  const origin = originOf(headers());
  const get = (k: string) => first(searchParams[k]);
  const parsed = await readAuthRequest(get, origin);
  if ('fatal' in parsed) {
    return (
      <Card>
        <h1 className="text-[17px] font-bold">Can’t connect this app</h1>
        <p className="mt-2 text-[13.5px] text-stone-600">{parsed.fatal}</p>
      </Card>
    );
  }
  if ('redirect' in parsed) redirect(parsed.redirect as string);
  const {client, req} = parsed;

  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    const back = `/oauth/authorize?${new URLSearchParams(Object.entries(searchParams).map(([k, v]) => [k, first(v) || ''])).toString()}`;
    redirect(`/login?callbackUrl=${encodeURIComponent(back)}`);
  }
  if (!session.user.notesEnabled) {
    return (
      <Card>
        <h1 className="text-[17px] font-bold">No access</h1>
        <p className="mt-2 text-[13.5px] text-stone-600">Your account doesn’t have access to notes, so it can’t be connected to an AI app.</p>
      </Card>
    );
  }

  const returnHost = new URL(req.redirectUri).host;
  const fields = {client_id: req.clientId, redirect_uri: req.redirectUri, code_challenge: req.codeChallenge, state: req.state, scope: req.scope, resource: req.resource, sig: signApproval(session.user.email, req)};
  return (
    <Card>
      <p className="text-[11.5px] font-semibold uppercase tracking-wide text-stone-500">Connect an app</p>
      <h1 className="mt-1 text-[19px] font-bold leading-snug">
        <span className="text-[#c2603f]">{client.clientName}</span> wants to use your workspace
      </h1>
      <p className="mt-1 text-[12.5px] text-stone-500">
        It will send you back to <b className="text-stone-700">{returnHost}</b>. Only allow this if you just started connecting it yourself.
      </p>
      <ul className="mt-4 space-y-1.5 rounded-xl bg-stone-50 p-3.5 text-[13px] text-stone-700">
        <li>• Search and read your notes, tasks, bookmarks and contacts</li>
        <li>• Create notes and tasks, add to notes, save bookmarks, mark tasks done</li>
        <li>• It can’t delete anything</li>
      </ul>
      <p className="mt-3 text-[12px] text-stone-500">
        Signed in as <b>{session.user.email}</b>. You can disconnect it any time on{' '}
        <a className="underline" href="/connect-claude">
          Connect Claude
        </a>
        .
      </p>
      <form action="/api/oauth/authorize" method="post" className="mt-5 flex gap-2">
        {Object.entries(fields).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <button type="submit" name="decision" value="deny" className="h-10 flex-1 rounded-xl text-[13.5px] font-semibold text-stone-600 ring-1 ring-stone-200 hover:bg-stone-50">
          Cancel
        </button>
        <button type="submit" name="decision" value="allow" className="h-10 flex-1 rounded-xl bg-stone-900 text-[13.5px] font-semibold text-white hover:bg-stone-800">
          Allow
        </button>
      </form>
    </Card>
  );
}
