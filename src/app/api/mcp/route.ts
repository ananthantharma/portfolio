/* eslint-disable @typescript-eslint/no-explicit-any */
import {NextResponse} from 'next/server';

import {isGreetingsAdmin} from '@/lib/greetingsServer';
import {originOf} from '@/lib/mcp/oauth';
import {logCall, userForToken} from '@/lib/mcp/store';
import {ToolError, TOOLS} from '@/lib/mcp/tools';
import {checkRateLimit} from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * A Model Context Protocol (MCP) server, so an AI app like Claude can use this site as a connector.
 * Streamable HTTP, without sessions: each POST carries one JSON-RPC message (or a batch) and gets a
 * JSON reply. Callers prove who they are with a personal token made on /connect-claude:
 *   Authorization: Bearer qtp_…
 */

const SERVER = {name: 'ananthan-workspace', title: 'My workspace (notes, tasks, bookmarks)', version: '1.0.0'};
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const INSTRUCTIONS =
  'Tools for the user’s personal workspace on their own website: notes (organised in notebooks and sections; vendor, project and people notebooks have one section per vendor, project or person), tasks, bookmarks and contacts. ' +
  'Before creating a note, call list_notebooks if you are unsure where it belongs. Ids come from earlier tool results. Nothing can be deleted through these tools.';

type Msg = {jsonrpc?: string; id?: string | number | null; method?: string; params?: any};
const reply = (id: Msg['id'], result: unknown) => ({jsonrpc: '2.0', id, result});
const failure = (id: Msg['id'], code: number, message: string) => ({jsonrpc: '2.0', id: id ?? null, error: {code, message}});

// Points OAuth apps (Gemini, Claude) at the sign-in metadata (RFC 9728)
const unauthorized = (req: Request, message: string, hadToken: boolean) =>
  NextResponse.json(failure(null, -32001, message), {
    status: 401,
    headers: {
      'WWW-Authenticate': `Bearer realm="mcp", resource_metadata="${originOf(req.headers)}/.well-known/oauth-protected-resource/api/mcp"${hadToken ? ', error="invalid_token"' : ''}`,
    },
  });

async function handle(msg: Msg, who: {userEmail: string; tokenId: string}) {
  const {id, method, params} = msg;
  switch (method) {
    case 'initialize': {
      const asked = params?.protocolVersion;
      return reply(id, {
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[1],
        capabilities: {tools: {listChanged: false}},
        serverInfo: SERVER,
        instructions: INSTRUCTIONS,
      });
    }
    case 'ping':
      return reply(id, {});
    case 'tools/list':
      return reply(id, {tools: TOOLS.filter(t => !t.name.startsWith('greeting') || isGreetingsAdmin(who.userEmail)).map(({run: _run, ...t}) => t)});
    case 'tools/call': {
      const tool = TOOLS.find(t => t.name === params?.name);
      if (!tool) return failure(id, -32602, `Unknown tool: ${params?.name}`);
      const args = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};
      try {
        const out = await tool.run(args, who.userEmail);
        void logCall(who.userEmail, who.tokenId, tool.name, out.summary, true);
        return reply(id, {content: [{type: 'text', text: out.text}], isError: false});
      } catch (e) {
        const known = e instanceof ToolError;
        if (!known) console.error(`MCP tool ${tool.name} failed:`, e);
        const message = known ? e.message : 'Something went wrong on the site. Try again in a moment.';
        void logCall(who.userEmail, who.tokenId, tool.name, String(args.title || args.query || args.id || args.url || ''), false, known ? e.message : String((e as Error)?.message || e));
        // Tool problems go back as results, so the AI can read them and correct itself
        return reply(id, {content: [{type: 'text', text: message}], isError: true});
      }
    }
    case 'resources/list':
      return reply(id, {resources: []});
    case 'prompts/list':
      return reply(id, {prompts: []});
    default:
      return failure(id, -32601, `Method not found: ${method}`);
  }
}

export async function POST(req: Request) {
  const header = req.headers.get('authorization') || '';
  const token = (header.match(/^(?:Bearer\s+)?(qtp_\S+)$/i)?.[1] || req.headers.get('x-api-key') || '').trim(); // with or without "Bearer "
  if (!token) return unauthorized(req, 'Add your personal token as "Authorization: Bearer <token>". Make one at /connect-claude.', false);
  let who: Awaited<ReturnType<typeof userForToken>>;
  try {
    who = await userForToken(token.trim());
  } catch (e) {
    console.error('MCP token check failed:', e);
    return NextResponse.json(failure(null, -32603, 'The site could not check your token right now. Try again in a moment.'), {status: 503, headers: {'Retry-After': '5'}});
  }
  if (!who) return unauthorized(req, 'This token is not valid, has expired or was revoked.', true);

  const caller = who;
  const limit = checkRateLimit(`mcp:${caller.tokenId}`, 120, 60_000);
  if (limit.limited) return NextResponse.json(failure(null, -32000, 'Too many requests. Slow down.'), {status: 429, headers: {'Retry-After': String(limit.retryAfterSec)}});

  const raw = await req.text();
  if (raw.length > 1_000_000) return NextResponse.json(failure(null, -32600, 'Request too large'), {status: 413});
  let body: Msg | Msg[];
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json(failure(null, -32700, 'Parse error'), {status: 400});
  }

  const list = Array.isArray(body) ? body : [body];
  const requests = list.filter(m => m && typeof m === 'object' && m.method && m.id !== undefined && m.id !== null);
  // Notifications (like notifications/initialized) and responses need no answer
  if (!requests.length) return new Response(null, {status: 202});
  const answers = await Promise.all(requests.map(m => handle(m, caller)));
  return NextResponse.json(Array.isArray(body) ? answers : answers[0], {headers: {'Cache-Control': 'no-store'}});
}

// No server-to-client stream and no sessions to end
export function GET() {
  return new Response(null, {status: 405, headers: {Allow: 'POST'}});
}
export function DELETE() {
  return new Response(null, {status: 405, headers: {Allow: 'POST'}});
}
