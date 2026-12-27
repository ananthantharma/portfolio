import type {ModelOption} from '../ai/ask';
import {notify} from '../shell/feedback';
import type {Attached} from './attach';
import {type Chat, isBlank, isBusy, isLoose, isRefiner, listedChat, lostFiles, nameFrom, newChat, newId, openedChat, requestFor, type SavedChat, titleWith, type Turn} from './chat';
import {askAI, deleteChat, listChats, readChat, renameChat, saveChat, words} from './server';

export interface ChatsState {
  chats: Chat[];
  /** The key of the chat that is shown */
  current: string;
  /** Whether the saved chats were read */
  isListed: boolean;
  listProblem?: string;
}
interface Options {
  keys: () => {gemini: string | null; openai: string | null};
  model: ModelOption;
  /** A question was answered, or not, in a chat that isn't on the screen */
  onDone: (chat: Chat, isAnswered: boolean) => void;
}
export type Chats = ReturnType<typeof makeChats>;

const whenStopped = (signal: AbortSignal) => new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(new Error('Stopped')), {once: true}));

/**
 * The chats of this visit. They go on without a screen: an answer lands in its own chat and is kept,
 * whatever is shown by then. Nothing is fetched before `show(true)`.
 */
export function makeChats({keys, model: firstModel, onDone}: Options) {
  const first = newChat(firstModel);
  let state: ChatsState = {chats: [first], current: first.key, isListed: false};
  let isOpen = false;
  /** The one picked last: new chats start with it */
  let picked = firstModel;
  /** Deleted, but it can still come back */
  const gone = new Map<string, Chat>();
  const running = new Map<string, AbortController>();
  const saves = new Map<string, {again: boolean; done: Promise<void>}>();
  const reading = new Set<string>();
  const listeners = new Set<() => void>();

  const set = (next: Partial<ChatsState>) => {
    state = {...state, ...next};
    listeners.forEach(tell => tell());
  };
  const find = (key: string) => state.chats.find(chat => chat.key === key) || gone.get(key);
  const patch = (key: string, next: Partial<Chat>) => {
    const deleted = gone.get(key);
    if (deleted) gone.set(key, {...deleted, ...next});
    else set({chats: state.chats.map(chat => (chat.key === key ? {...chat, ...next} : chat))});
  };
  const patchTurn = (key: string, id: string, next: Partial<Turn>) => {
    const turns = find(key)?.turns;
    if (turns) patch(key, {turns: turns.map(turn => (turn.id === id ? {...turn, ...next} : turn))});
  };
  const isShown = (key: string) => isOpen && state.current === key;

  // ─── The saved chats ───────────────────────────────────────────────────────
  /** One save per chat at a time: a second one while the first is on its way would make a second chat. */
  const save = (key: string): Promise<void> => {
    const busy = saves.get(key);
    if (busy) {
      busy.again = true;
      return busy.done;
    }
    const job = {again: false, done: Promise.resolve()};
    const run = async () => {
      patch(key, {save: 'saving', saveProblem: undefined});
      try {
        do {
          job.again = false;
          const chat = find(key);
          if (!chat) break;
          const {_id, updatedAt} = await saveChat(chat);
          patch(key, {id: _id, version: updatedAt});
        } while (job.again);
        patch(key, {save: undefined});
      } catch (cause) {
        patch(key, {save: 'failed', saveProblem: words(cause)});
      } finally {
        saves.delete(key);
      }
    };
    saves.set(key, job);
    job.done = run();
    return job.done;
  };

  const read = async (key: string) => {
    const id = find(key)?.id;
    if (!id || reading.has(key)) return;
    reading.add(key);
    patch(key, {loadProblem: undefined});
    try {
      const {turns, ...saved} = openedChat(await readChat(id));
      const chat = find(key);
      // What was asked meanwhile is newer than what comes in
      if (chat && !isBusy(chat) && !chat.save) patch(key, {...saved, turns: [...(turns || []), ...(chat.turns || []).filter(isLoose)]});
    } catch (cause) {
      patch(key, {loadProblem: words(cause)});
    } finally {
      reading.delete(key);
    }
  };

  /** Brings in what changed on other devices. What is under way here stays as it is. */
  const merge = (saved: SavedChat[], known: Set<string | undefined>) => {
    const deleted = new Set([...gone.values()].map(chat => chat.id));
    const left = new Map(saved.filter(each => !deleted.has(each._id)).map(each => [each._id, each]));
    const stale: string[] = [];
    const ours = state.chats.flatMap(chat => {
      const theirs = chat.id && left.get(chat.id);
      if (chat.id) left.delete(chat.id);
      if (!chat.id || isBusy(chat) || chat.save) return [chat];
      const hasLoose = !!chat.turns?.some(isLoose);
      // Not in the list: deleted somewhere else, or saved after the list was made
      if (!theirs) return known.has(chat.id) && !hasLoose ? [] : [chat];
      if (theirs.updatedAt === chat.version) return [chat];
      const isRead = !!chat.turns && (hasLoose || chat.key === state.current);
      if (isRead) stale.push(chat.key);
      return [{...listedChat(theirs), key: chat.key, turns: isRead ? chat.turns : null}];
    });
    set({chats: [...ours, ...[...left.values()].map(listedChat)], isListed: true, listProblem: undefined});
    if (!find(state.current)) start();
    stale.forEach(key => void read(key));
  };
  let lists = 0;
  const refresh = async () => {
    const at = ++lists;
    const known = new Set(state.chats.map(chat => chat.id));
    set({listProblem: undefined});
    try {
      const saved = await listChats();
      if (at === lists) merge(saved, known);
    } catch (cause) {
      if (at === lists) set({listProblem: words(cause)});
    }
  };

  // ─── Going from chat to chat ───────────────────────────────────────────────
  const open = (key: string) => {
    // It may have been deleted since "Show" was offered
    if (!state.chats.some(chat => chat.key === key)) return;
    set({current: key});
    patch(key, {isNew: false});
    if (!find(key)?.turns) void read(key);
  };
  /** A new chat, or the one where nothing was asked yet. */
  const start = (isForEmail = false) => {
    const blank = state.chats.find(chat => isBlank(chat) && isRefiner(chat) === isForEmail);
    const chat = blank ? {...blank, model: picked} : newChat(picked, isForEmail);
    set({chats: [chat, ...state.chats.filter(each => each !== blank)], current: chat.key});
  };
  const show = (isShowing: boolean) => {
    isOpen = isShowing;
    if (!isShowing) return;
    patch(state.current, {isNew: false});
    void refresh();
  };

  // ─── Asking ────────────────────────────────────────────────────────────────
  const answer = async (key: string, id: string) => {
    const chat = find(key);
    const at = chat?.turns?.findIndex(turn => turn.id === id) ?? -1;
    const turn = chat?.turns?.[at];
    if (!chat?.turns || !turn?.question || running.has(key)) return;
    const {model} = chat;
    const old = turn.answer;
    const request = new AbortController();
    const {signal} = request;
    running.set(key, request);
    patchTurn(key, id, {problem: undefined, since: Date.now(), state: 'busy', step: undefined});
    try {
      if (model.provider === 'openai' && turn.files.some(file => file.kind === 'pdf')) throw new Error('OpenAI can’t read a PDF here. Pick a Google model and try again.');
      const slow = turn.files.find(file => file.get().status !== 'ready');
      if (slow) patchTurn(key, id, {step: `${slow.kind === 'pdf' ? 'Uploading' : 'Reading'} ${slow.name}`});
      const files = await Promise.race([Promise.all(turn.files.map(file => file.load())), whenStopped(signal)]);
      if (slow) patchTurn(key, id, {since: Date.now(), step: undefined});
      const text = await askAI(requestFor({before: chat.turns.slice(0, at), files, isForEmail: isRefiner(chat), keys: keys(), model, text: turn.question.text}), signal);
      if (signal.aborted) return;
      running.delete(key);
      patchTurn(key, id, {answer: {at: Date.now(), by: model.label, role: model.provider === 'gemini' ? 'model' : 'assistant', text}, kept: undefined, since: undefined, state: undefined});
      patch(key, {at: Date.now(), isNew: !isShown(key)});
      void save(key);
      if (old && isShown(key))
        notify('There is a new answer.', {
          action: {
            label: 'Back to the old one',
            run: () => {
              patchTurn(key, id, {answer: old});
              void save(key);
            },
          },
        });
    } catch (cause) {
      if (signal.aborted) return;
      running.delete(key);
      patchTurn(key, id, {problem: words(cause), since: undefined, state: 'failed', step: undefined});
    }
    const now = find(key);
    if (now && !gone.has(key) && !isShown(key)) onDone(now, !now.turns?.some(each => each.id === id && each.state === 'failed'));
  };
  const stop = (key: string) => {
    running.get(key)?.abort();
    running.delete(key);
    const turn = find(key)?.turns?.find(each => each.state === 'busy');
    if (turn) patchTurn(key, turn.id, {since: undefined, state: turn.answer ? undefined : 'stopped', step: undefined});
  };
  /** Whether it was asked: one question at a time, and only once the chat was read. */
  const ask = (key: string, text: string, files: Attached[]) => {
    const chat = find(key);
    if (!chat?.turns || isBusy(chat)) return false;
    const turn: Turn = {files, id: newId(), question: {at: Date.now(), text}};
    patch(key, {at: Date.now(), title: isBlank(chat) ? titleWith(chat, nameFrom(text, files)) : chat.title, turns: [...chat.turns, turn]});
    void answer(key, turn.id);
    return true;
  };
  /** Takes a question without an answer out of the chat, to be changed. */
  const takeBack = (key: string, id: string) => {
    const chat = find(key);
    const turn = chat?.turns?.find(each => each.id === id);
    if (!chat?.turns || !turn?.question) return null;
    const turns = chat.turns.filter(each => each !== turn);
    patch(key, {title: turns.length || chat.id ? chat.title : titleWith(chat, ''), turns});
    return {files: turn.files, text: lostFiles(turn.question.text) ? '' : turn.question.text};
  };

  // ─── Changing a chat ───────────────────────────────────────────────────────
  const rename = async (key: string, name: string) => {
    const chat = find(key);
    if (!chat) return;
    const title = titleWith(chat, name);
    patch(key, {title});
    if (saves.has(key)) return void save(key);
    if (!chat.id) return;
    try {
      patch(key, {version: (await renameChat(chat.id, title)).updatedAt});
    } catch (cause) {
      if (find(key)?.title === title) patch(key, {title: chat.title});
      notify(`Not renamed. ${words(cause)}`, {tone: 'error'});
    }
  };
  /** Out of the list. `putBack` undoes it, `destroy` makes it final. */
  const take = (key: string) => {
    const chat = find(key);
    if (!chat) return;
    gone.set(key, chat);
    set({chats: state.chats.filter(each => each !== chat)});
    if (state.current === key) start();
  };
  const putBack = (key: string) => {
    const chat = gone.get(key);
    if (!chat) return;
    gone.delete(key);
    set({chats: [...state.chats, chat]});
    if (chat.save === 'failed') void save(key);
  };
  const destroy = async (key: string, isLeaving: boolean) => {
    stop(key);
    if (!isLeaving) await saves.get(key)?.done;
    const id = gone.get(key)?.id;
    if (id) await deleteChat(id, isLeaving);
  };

  return {
    ask,
    answer: (key: string, id: string) => void answer(key, id),
    destroy,
    get: () => state,
    open,
    pick: (key: string, model: ModelOption) => {
      picked = model;
      patch(key, {model});
    },
    putBack,
    read,
    refresh,
    rename,
    /** Tries again what could not be saved */
    save,
    saveAll: () => state.chats.forEach(chat => chat.save === 'failed' && void save(chat.key)),
    show,
    start,
    stop,
    subscribe: (tell: () => void) => {
      listeners.add(tell);
      return () => void listeners.delete(tell);
    },
    take,
    takeBack,
  };
}
