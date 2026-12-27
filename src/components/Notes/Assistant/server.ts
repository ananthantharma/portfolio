import {readAnswer} from '../ai/ask';
import {type Chat, messagesOf, type SavedChat} from './chat';

const CHATS = '/api/ai-chat/sessions';
const JSON_TYPE = {'Content-Type': 'application/json'};

class Refused extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
/** What went wrong, in words for the person. */
export const words = (cause: unknown) => (cause instanceof TypeError ? 'You seem to be offline.' : cause instanceof Error ? cause.message : 'Something went wrong.');

async function send<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, options);
  const json = await res.json().catch(() => null);
  if (res.ok && json) return json.data as T;
  if (res.status === 401) throw new Refused('You are signed out. Sign in again in another tab, then try again.', 401);
  const reason = String(json?.error || 'The server didn’t answer.');
  throw new Refused(/[.!?]$/.test(reason) ? reason : `${reason}.`, res.status);
}
function write<T>(method: 'POST' | 'PUT', body: object) {
  return send<T>(CHATS, {body: JSON.stringify(body), headers: JSON_TYPE, method});
}

/** Every chat, without what was said in it; the one that changed last is first. */
export const listChats = async () => (await send<SavedChat[]>(CHATS)) || [];
export const readChat = (id: string) =>
  send<SavedChat>(`${CHATS}?id=${encodeURIComponent(id)}`).catch(cause => {
    throw cause instanceof Refused && cause.status === 404 ? new Error('It was deleted on another device.') : cause;
  });
export const renameChat = (id: string, title: string) => write<SavedChat>('PUT', {id, title});

/** Keeps a chat: a new one the first time, the same one after that. */
export async function saveChat({id, model, title, turns}: Chat) {
  const chat = {messages: messagesOf(turns || []), model: model.id, provider: model.provider, title};
  if (!id) return write<SavedChat>('POST', chat);
  try {
    return await write<SavedChat>('PUT', {id, ...chat});
  } catch (cause) {
    // It was deleted on another device, but it goes on here
    if (cause instanceof Refused && cause.status === 404) return write<SavedChat>('POST', chat);
    throw cause;
  }
}
export async function deleteChat(id: string, isLeaving: boolean) {
  try {
    await send(`${CHATS}?id=${encodeURIComponent(id)}`, {keepalive: isLeaving, method: 'DELETE'});
  } catch (cause) {
    if (!(cause instanceof Refused) || cause.status !== 404) throw cause;
  }
}

/** A request may hold 4.5 MB */
const LARGEST = 4_400_000;
/** Asks the AI. The answer comes in one piece. */
export async function askAI({body, url}: {body: object; url: string}, signal: AbortSignal) {
  const sent = JSON.stringify(body);
  if (new Blob([sent]).size > LARGEST) throw new Error('That is too much to send at once. Take out a file, or use smaller ones.');
  const res = await fetch(url, {body: sent, headers: JSON_TYPE, method: 'POST', signal});
  if (res.status === 401 || res.status === 403)
    throw new Error(/openai/.test(url) ? 'OpenAI isn’t turned on for your account. Pick a Google model and try again.' : 'The AI isn’t turned on for your account, or you are signed out.');
  if (res.status === 504) throw new Error('The answer took too long. Try again, or pick a faster model.');
  const answer = await readAnswer(res);
  if (!answer) throw new Error('The answer was empty. Try again.');
  return answer;
}
