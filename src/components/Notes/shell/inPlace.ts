import {notify} from './feedback';
import {isOffline, type Keeper, lookAfter} from './unsaved';

interface How {
  /** What it is, for a notice */
  label: string;
  send: (text: string) => Promise<unknown>;
}
/** A text that is written in place, like a note under a document. */
interface Written extends Keeper {
  error: string;
  how: How;
  /** Whether it is on the screen: a failed save is told there */
  isOpen: boolean;
  /** Resolves to why it couldn't be saved, or to nothing. Whoever asks while it is on its way gets the same answer. */
  send: () => Promise<string>;
  /** What was written and isn't saved */
  text: string | null;
}

/** Everything written and not saved yet, also what was left behind when its place was left. */
const written = new Map<string, Written>();

/** What couldn't be saved after its place was left. It is there again when that is opened. */
export function unsavedAt(id: string) {
  const {error = '', text = null} = written.get(id) || {};
  return error && text !== null ? {error, text} : null;
}

/** Saves what was left behind, and says when that doesn't work. */
async function finish(mine: Written, isAsked = false) {
  const hadFailed = !!mine.error;
  await mine.send();
  if (mine.isOpen) return;
  if (mine.error) notify(`“${mine.how.label}” isn’t saved. ${mine.error}`, {action: {label: 'Try again', run: () => void finish(mine, true)}, tone: 'error'});
  // It was written on while the first part was being saved
  else if (mine.text !== null) void finish(mine);
  else if (hadFailed && isAsked) notify(`Saved: ${mine.how.label}`);
}

function create(id: string, how: How): Written {
  let saving: Promise<string> | null = null;
  const sendNow = async () => {
    const {text} = mine;
    if (text === null) return '';
    try {
      await mine.how.send(text);
      mine.error = '';
      if (mine.text === text) mine.text = null;
      if (mine.text === null && written.get(id) === mine) written.delete(id);
    } catch (cause) {
      mine.error = cause instanceof Error ? cause.message : 'It couldn’t be saved. Try again.';
    }
    return mine.error;
  };
  const mine: Written = {
    error: '',
    how,
    isOpen: true,
    isSafeToLeave: () => mine.text === null || (!mine.error && !isOffline()),
    leave: () => void sendNow(),
    save: () => {
      if (!mine.isOpen) void finish(mine);
    },
    send: () => {
      saving =
        saving ||
        sendNow().finally(() => {
          saving = null;
        });
      return saving;
    },
    text: null,
  };
  return mine;
}

/** Its place is on the screen. What is in `how` may change as long as it is. */
export function openText(id: string, how: How) {
  const mine = written.get(id) || create(id, how);
  mine.how = how;
  mine.isOpen = true;
  lookAfter(written);
  return {
    /** Its place is left: what was written there is saved by itself. */
    close: () => {
      mine.isOpen = false;
      if (mine.text !== null) void finish(mine);
    },
    save: mine.send,
    /** What it says now. Null: as it is stored */
    write: (text: string | null) => {
      mine.text = text;
      if (text !== null) written.set(id, mine);
      else {
        mine.error = '';
        if (written.get(id) === mine) written.delete(id);
      }
    },
  };
}
