'use client';
/* eslint-disable react-memo/require-usememo, react-memo/require-memo, react/jsx-sort-props */
import {AlertTriangle, Check, CheckCircle2, Copy, KeyRound, Loader2, Plug, ShieldCheck, Trash2, XCircle} from 'lucide-react';
import Link from 'next/link';
import React, {useCallback, useEffect, useState} from 'react';

/**
 * Connect Claude (claude.ai, the desktop app and the phone app) to this site as a custom connector.
 * You make a personal token here and paste it into Claude; Claude can then use your notes, tasks,
 * bookmarks and contacts through /api/mcp.
 */

type TokenInfo = {id: string; name: string; hint: string; createdAt: string; lastUsedAt: string | null; kind?: 'oauth'};
type CallInfo = {tool: string; summary: string; ok: boolean; error?: string; at: string};

const CAN = [
  ['Notes', 'search and read notes, see your notebooks, create notes, add to a note'],
  ['Tasks', 'list and read tasks, create and change them with every field (category, group, assignee, steps, tags, repeat…), mark them done'],
  ['Bookmarks', 'search bookmarks and save links (with their preview)'],
  ['Contacts', 'look people up'],
];

const when = (iso: string | null) => {
  if (!iso) return 'never';
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.floor(m / 60)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, {day: 'numeric', month: 'short', year: 'numeric'});
};

function CopyField({label, value, secret}: {label: string; value: string; secret?: boolean}) {
  const [done, setDone] = useState(false);
  return (
    <div>
      <p className="mb-1 text-[11.5px] font-semibold uppercase tracking-wide text-stone-500">{label}</p>
      <div className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${secret ? 'border-amber-300 bg-amber-50' : 'border-stone-200 bg-stone-50'}`}>
        <code className="min-w-0 flex-1 break-all font-mono text-[13px] text-stone-800">{value}</code>
        <button
          type="button"
          onClick={() =>
            navigator.clipboard.writeText(value).then(() => {
              setDone(true);
              setTimeout(() => setDone(false), 1500);
            })
          }
          className="flex flex-shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[12px] font-semibold text-stone-700 ring-1 ring-stone-200 hover:ring-stone-300">
          {done ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          {done ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  );
}

export default function ConnectClaudePage() {
  const [tokens, setTokens] = useState<TokenInfo[] | null>(null);
  const [calls, setCalls] = useState<CallInfo[]>([]);
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState('Claude');
  const [making, setMaking] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);
  const [origin, setOrigin] = useState('');

  const load = useCallback(async () => {
    const res = await fetch('/api/mcp-tokens', {cache: 'no-store'});
    if (res.status === 401) return setSignedOut(true);
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setTokens([]);
      return setError(data?.error || 'Could not load your tokens');
    }
    setTokens(data.tokens);
    setCalls(data.calls);
  }, []);
  useEffect(() => {
    setOrigin(window.location.origin);
    void load();
  }, [load]);

  const make = async () => {
    setMaking(true);
    setError('');
    try {
      const res = await fetch('/api/mcp-tokens', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name})});
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Could not make a token');
      setFresh(data.token);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not make a token');
    } finally {
      setMaking(false);
    }
  };
  const revoke = async (t: TokenInfo) => {
    if (!confirm(`${t.kind === 'oauth' ? 'Disconnect' : 'Revoke'} “${t.name}”${t.hint ? ` (…${t.hint})` : ''}?\n\nAnything using it stops working straight away.`)) return;
    const res = await fetch(`/api/mcp-tokens/${t.id}`, {method: 'DELETE'});
    if (!res.ok) setError('Could not revoke the token');
    await load();
  };

  const mcpUrl = `${origin}/api/mcp`;

  if (signedOut) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-stone-100 p-6">
        <div className="max-w-sm rounded-2xl bg-white p-6 text-center shadow-sm">
          <p className="text-[15px] font-semibold text-stone-800">Sign in to connect Claude</p>
          <Link href="/login" className="mt-4 inline-block rounded-xl bg-stone-900 px-4 py-2 text-[13px] font-semibold text-white hover:bg-stone-800">
            Go to sign in
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-stone-100 px-4 py-10 text-stone-900">
      <div className="mx-auto max-w-2xl space-y-5">
        <header className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#d97757] text-white">
            <Plug className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-[22px] font-bold tracking-tight">Connect Claude</h1>
            <p className="text-[13px] text-stone-500">Let Claude use your notes, tasks, bookmarks and contacts, on the web, desktop and phone apps.</p>
          </div>
        </header>

        {error && <p className="rounded-xl bg-red-50 px-4 py-2.5 text-[13px] font-medium text-red-700">{error}</p>}

        {/* Step 1 */}
        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
          <h2 className="flex items-center gap-2 text-[15px] font-bold">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-stone-900 text-[12px] text-white">1</span> Make a personal token
          </h2>
          {fresh ? (
            <div className="mt-4 space-y-3">
              <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-[12.5px] text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                Copy this now. It won’t be shown again. Anyone with it can read and add to your notes and tasks, so don’t share it.
              </p>
              <CopyField label="Your token (paste into Claude as the API key)" value={fresh} secret />
              <button type="button" onClick={() => setFresh(null)} className="text-[12.5px] font-semibold text-stone-500 hover:text-stone-800">
                I’ve copied it
              </button>
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <input
                value={name}
                onChange={e => setName(e.target.value)}
                maxLength={60}
                aria-label="Token name"
                className="h-10 min-w-[200px] flex-1 rounded-xl border border-stone-200 px-3 text-[14px] outline-none focus:border-stone-400"
              />
              <button
                type="button"
                disabled={making || tokens === null}
                onClick={() => void make()}
                className="flex h-10 items-center gap-2 rounded-xl bg-stone-900 px-4 text-[13px] font-semibold text-white hover:bg-stone-800 disabled:opacity-50">
                {making ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />} Make token
              </button>
            </div>
          )}
        </section>

        {/* Step 2 */}
        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
          <h2 className="flex items-center gap-2 text-[15px] font-bold">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-stone-900 text-[12px] text-white">2</span> Add it to Claude
          </h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-[13.5px] leading-relaxed text-stone-700">
            <li>
              On <b>claude.ai</b> or the Claude desktop app, open <b>Customize → Connectors</b>{' '}
              <a className="text-[#c2603f] underline" href="https://claude.ai/customize/connectors" rel="noreferrer" target="_blank">
                (open it)
              </a>
              , click <b>+ Add</b> and choose <b>Add custom connector</b> (on some accounts: <b>Add → Custom → Web</b>).
            </li>
            <li>
              Paste this as the server URL and click <b>Continue</b>:
            </li>
          </ol>
          <div className="mt-2 pl-5">
            <CopyField label="Remote MCP server URL" value={mcpUrl} />
          </div>
          <ol start={3} className="mt-3 list-decimal space-y-2 pl-5 text-[13.5px] leading-relaxed text-stone-700">
            <li>
              Name it something like <b>My workspace</b>. For <b>Sign-in method</b> choose <b>API key</b>, set <b>Send as</b> to <b>Authorization: Bearer</b>, and paste the token from step 1 (
              <code className="rounded bg-stone-100 px-1">qtp_…</code>). Click <b>Add</b>.
            </li>
            <li>
              In a chat, click <b>+</b> (bottom left) → <b>Connectors</b> and switch it on, then ask things like “what tasks are due this week?” or “create a note in my Acme notebook summarising this”.
            </li>
          </ol>
          <p className="mt-3 pl-5 text-[12px] text-stone-500">Add it on the web or desktop; it then shows up in the Claude phone app too. Don’t see “Add”? On a Team or Enterprise (work) account only the organisation’s owner can add custom connectors, under Organization settings → Connectors.</p>
        </section>

        {/* Gemini / OAuth */}
        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
          <h2 className="text-[15px] font-bold">Gemini (or any app that signs in with OAuth)</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-[13.5px] leading-relaxed text-stone-700">
            <li>
              In the Gemini web app, add a custom connector (<b>Connect to an MCP server</b>) and paste the server URL above.
            </li>
            <li>
              Leave <b>Client ID</b> and <b>Client secret</b> empty (clear them if your browser filled them in) and click <b>Next</b>.
            </li>
            <li>
              Sign in to this site if asked, check the app’s name, and click <b>Allow</b>. No token to copy: it shows up below as “signed in”.
            </li>
          </ol>
          <p className="mt-3 text-[12px] text-stone-500">Claude can connect this way too: add the connector with sign-in method <b>OAuth</b> instead of API key.</p>
        </section>

        {/* What it can do */}
        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
          <h2 className="flex items-center gap-2 text-[15px] font-bold">
            <ShieldCheck className="h-4 w-4 text-emerald-600" /> What Claude can do
          </h2>
          <ul className="mt-3 space-y-1.5 text-[13.5px] text-stone-700">
            {CAN.map(([k, v]) => (
              <li key={k}>
                <b>{k}:</b> {v}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12.5px] text-stone-500">It only ever sees your own data, and it can’t delete anything. Revoke the token below to cut it off.</p>
        </section>

        {/* Tokens */}
        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
          <h2 className="text-[15px] font-bold">Your tokens</h2>
          {tokens === null ? (
            <Loader2 className="mt-3 h-5 w-5 animate-spin text-stone-400" />
          ) : !tokens.length ? (
            <p className="mt-2 text-[13px] text-stone-500">None yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-stone-100">
              {tokens.map(t => (
                <li key={t.id} className="flex items-center gap-3 py-2.5">
                  <KeyRound className="h-4 w-4 flex-shrink-0 text-stone-400" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-semibold">
                      {t.name}{' '}
                      {t.kind === 'oauth' ? (
                        <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-sky-700">signed in</span>
                      ) : (
                        <span className="font-mono text-[12px] font-normal text-stone-400">…{t.hint}</span>
                      )}
                    </p>
                    <p className="text-[11.5px] text-stone-500">
                      Made {when(t.createdAt)} · last used {when(t.lastUsedAt)}
                    </p>
                  </div>
                  <button type="button" onClick={() => void revoke(t)} className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-red-600 hover:bg-red-50">
                    <Trash2 className="h-3.5 w-3.5" /> Revoke
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Activity */}
        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-stone-200">
          <h2 className="text-[15px] font-bold">Recent activity</h2>
          {!calls.length ? (
            <p className="mt-2 text-[13px] text-stone-500">Nothing yet. Everything Claude does through the connector is listed here.</p>
          ) : (
            <ul className="mt-3 space-y-1.5">
              {calls.map((c, i) => (
                <li key={i} className="flex items-start gap-2 text-[12.5px]">
                  {c.ok ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-emerald-600" /> : <XCircle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-red-500" />}
                  <span className="min-w-0 flex-1">
                    <b className="font-mono text-[11.5px]">{c.tool}</b> {c.summary && <span className="text-stone-600">· {c.summary}</span>}
                    {c.error && <span className="block text-red-600">{c.error}</span>}
                  </span>
                  <span className="flex-shrink-0 text-stone-400">{when(c.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
