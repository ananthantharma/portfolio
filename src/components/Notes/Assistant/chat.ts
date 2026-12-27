import {DEFAULT_MODEL, MODEL_OPTIONS, type ModelOption} from '../ai/ask';
import type {Attached, Attachment} from './attach';

/*
 * What a chat is, what the AI gets to read of it, and how it is kept. No screen and no requests.
 * The server keeps the words of a chat only: its pictures and files last as long as this visit.
 */

/** Goes along with every question of an ordinary chat */
const PLAIN_ANSWERS = `Do not use LaTeX or math symbols (like $ or \\mathbf) for simple numbers or tables. Use plain text and standard Markdown tables only. Each row must be on a new line.`;

/** Goes along with every question of the email refiner */
const REFINE_EMAILS = `Restructure, rephrase, or completely rewrite the content as deemed necessary for clarity and impact.

Enhance style and vocabulary, focusing on office settings and emails. When a user provides text, begins correcting grammar and rewording as necessary for clarity. You can rearrange the structure to flow well if needed. The assistant's interactions are minimal but approachable and helpful, inquiring in a friendly manner for any clarifications about the text's context or specific rewording preferences. Make sure to use words that are frequently used in everyday office setting.

avoid using:

1. --

2. -

3. ;

4. bullet points

5. em-dashes

6. I am writing

7. Hope you are well`;

/** One thing that was said, as the server keeps it. Google's answers are from the 'model', OpenAI's from the 'assistant'. */
export interface Message {
  content: string;
  role: 'assistant' | 'model' | 'user';
  timestamp: number;
}
export interface SavedChat {
  _id: string;
  messages?: Message[];
  model: string;
  provider: string;
  title: string;
  updatedAt: string;
}

export interface Answer {
  at: number;
  /** The model it is from, when it was asked in this visit */
  by?: string;
  role: 'assistant' | 'model';
  text: string;
}
/** A question and its answer. */
export interface Turn {
  answer?: Answer;
  files: Attached[];
  id: string;
  /** The messages it was read from: they stay in the chat until there is a new answer */
  kept?: Message[];
  /** Why there is no answer */
  problem?: string;
  /** Missing when an answer was kept without its question */
  question?: {at: number; text: string};
  /** Since when it is being answered */
  since?: number;
  state?: 'busy' | 'failed' | 'stopped';
  /** What has to happen before it can be asked: a file that is on its way */
  step?: string;
}
export interface Chat {
  /** When something was last said */
  at: number;
  /** The server's, once it is saved */
  id?: string;
  /** It has an answer that wasn't seen yet */
  isNew?: boolean;
  /** Stays the same for as long as the page is open */
  key: string;
  loadProblem?: string;
  model: ModelOption;
  save?: 'failed' | 'saving';
  saveProblem?: string;
  title: string;
  /** Null until it is opened */
  turns: Turn[] | null;
  /** When the server last changed it: another device may be further by now */
  version?: string;
}

let made = 0;
export const newId = () => `${Date.now()}-${++made}`;

// ─── Names ───────────────────────────────────────────────────────────────────
/** The title tells the email refiner's chats apart, so they keep their instructions on every device. */
const REFINER = 'Email Refiner';
export const isRefiner = ({title}: Pick<Chat, 'title'>) => title === REFINER || title.startsWith(`${REFINER}: `);
export const nameOf = (chat: Pick<Chat, 'title'>) => (isRefiner(chat) ? chat.title.slice(REFINER.length + 2) || 'Email refiner' : chat.title || 'New chat');
export const titleWith = (chat: Pick<Chat, 'title'>, name: string) => (isRefiner(chat) ? `${REFINER}: ${name}` : name);

const LONGEST_NAME = 60;
/** The first words of a question, or its files when it has no words. */
export function nameFrom(text: string, files: {name: string}[]) {
  const line = text.replace(/\s+/g, ' ').trim() || files.map(file => file.name).join(', ');
  if (line.length <= LONGEST_NAME) return line;
  const cut = line.slice(0, LONGEST_NAME);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), LONGEST_NAME / 2)).trim()}…`;
}

// ─── Chats ───────────────────────────────────────────────────────────────────
export const newChat = (model: ModelOption, isForEmail = false): Chat => ({at: Date.now(), key: `new-${newId()}`, model, title: isForEmail ? REFINER : '', turns: []});
/** Nothing was asked in it yet */
export const isBlank = (chat: Chat) => !chat.id && !chat.turns?.length;
export const isBusy = (chat: Chat) => !!chat.turns?.some(turn => turn.state === 'busy');
/** The page is the only place that has it */
export const isUnsaved = (chat: Chat) => chat.save === 'failed' || (!chat.id && !chat.save && !isBusy(chat));

const modelOf = ({model, provider}: SavedChat) => MODEL_OPTIONS.find(m => m.id === model) || (provider === 'openai' && MODEL_OPTIONS.find(m => m.provider === 'openai')) || DEFAULT_MODEL;
const timeOf = (iso: string) => new Date(iso).getTime() || 0;

/** A chat as it stands in the list; what was said in it is read when it is opened. */
export const listedChat = (saved: SavedChat): Chat => ({at: timeOf(saved.updatedAt), id: saved._id, key: saved._id, model: modelOf(saved), title: saved.title, turns: null});
export const openedChat = (saved: SavedChat): Partial<Chat> => ({loadProblem: undefined, model: modelOf(saved), title: saved.title, turns: turnsOf(saved.messages || []), version: saved.updatedAt});

// ─── What was said ───────────────────────────────────────────────────────────
/** Errors used to be kept as if they were answers. */
const OLD_ERROR = /^Error: ([\s\S]*?)\.? Please check your API key and try again\.$/;
const ONLY_FILES = /^\[Attached (\d+) file\(s\)\]$/;
/** How many files a kept question had, when it was files only: they are not kept. */
export const lostFiles = (text: string) => Number(text.match(ONLY_FILES)?.[1] || 0);
/** A question without an answer that only this page has */
export const isLoose = ({answer, kept}: Turn) => !answer && !kept;
const wordsOf = ({files, question}: Turn) => question?.text || `[Attached ${files.length} file(s)]`;

function turnsOf(messages: Message[]): Turn[] {
  const turns: Turn[] = [];
  for (const message of messages) {
    const last = turns[turns.length - 1];
    if (message.role === 'user') {
      turns.push({files: [], id: newId(), kept: [message], problem: 'This question wasn’t answered.', question: {at: message.timestamp, text: message.content}, state: 'failed'});
      continue;
    }
    const isAnswer = !!last?.question && last.kept?.length === 1;
    const turn: Turn = isAnswer ? last : {files: [], id: newId(), kept: []};
    const error = message.content.match(OLD_ERROR);
    const next: Turn = {...turn, kept: [...(turn.kept || []), message]};
    if (error && isAnswer) next.problem = `${error[1]}.`;
    else Object.assign(next, {answer: {at: message.timestamp, role: message.role, text: message.content}, problem: undefined, state: undefined});
    turns.splice(isAnswer ? turns.length - 1 : turns.length, 1, next);
  }
  return turns;
}

/** What is kept: questions that were answered, and what was already kept before. */
export const messagesOf = (turns: Turn[]): Message[] =>
  turns.flatMap(turn => {
    const {answer, kept = [], question} = turn;
    if (!answer) return kept;
    const reply: Message = {content: answer.text, role: answer.role, timestamp: answer.at};
    return question ? [{content: wordsOf(turn), role: 'user', timestamp: question.at}, reply] : [reply];
  });

/** The whole chat as text, to paste somewhere else. */
export const chatText = (turns: Turn[]) =>
  turns
    .filter(turn => turn.answer)
    .map(turn => [turn.question && `**Question**\n\n${wordsOf(turn)}`, `**Answer**\n\n${turn.answer?.text}`].filter(Boolean).join('\n\n'))
    .join('\n\n---\n\n');

// ─── What the AI gets to read ────────────────────────────────────────────────
interface Question {
  /** What was said before: only what was answered goes along */
  before: Turn[];
  files: Attachment[];
  isForEmail: boolean;
  keys: {gemini: string | null; openai: string | null};
  model: ModelOption;
  text: string;
}
const asText = ({content, name}: Attachment) => `\n\n--- Start of attached file: ${name} ---\n${content}\n--- End of attached file ---\n\n`;

export function requestFor({before, files, isForEmail, keys, model, text}: Question): {body: object; url: string} {
  const system = isForEmail ? REFINE_EMAILS : PLAIN_ANSWERS;
  const said = before.flatMap(turn => (turn.question && turn.answer ? [{answer: turn.answer.text, question: wordsOf(turn)}] : []));
  if (model.provider === 'gemini')
    return {
      body: {
        apiKey: keys.gemini || 'GEMINI_SCOPED',
        attachments: files,
        history: said.flatMap(({answer, question}) => [
          {role: 'user', parts: question},
          {role: 'model', parts: answer},
        ]),
        model: model.id,
        prompt: text,
        systemInstruction: system,
        useSearch: false,
      },
      url: '/api/gemini/generate',
    };
  // OpenAI has no place for text files: they go into the question, worded as the server does it for Google
  const words = text + files.filter(file => file.type === 'text').map(asText).join('');
  const pictures = files.filter(file => file.type === 'image');
  return {
    body: {
      apiKey: keys.openai || 'MANAGED',
      messages: [
        {content: system, role: 'system'},
        ...said.flatMap(({answer, question}) => [
          {content: question, role: 'user'},
          {content: answer, role: 'assistant'},
        ]),
        {content: pictures.length ? [{text: words, type: 'text'}, ...pictures.map(({content}) => ({image_url: {url: content}, type: 'image_url'}))] : words, role: 'user'},
      ],
      model: model.id,
    },
    url: '/api/openai/generate',
  };
}
