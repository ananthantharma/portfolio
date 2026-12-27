import {
  AdjustmentsHorizontalIcon,
  BellAlertIcon,
  BookmarkIcon,
  BuildingOffice2Icon,
  CalendarDaysIcon,
  ChatBubbleBottomCenterTextIcon,
  ClipboardDocumentCheckIcon,
  CloudIcon,
  DocumentMagnifyingGlassIcon,
  ExclamationCircleIcon,
  FaceSmileIcon,
  FlagIcon,
  LightBulbIcon,
  MicrophoneIcon,
  PencilSquareIcon,
  PhotoIcon,
  PresentationChartBarIcon,
  RectangleStackIcon,
  ScaleIcon,
  ShareIcon,
  ShieldCheckIcon,
  SparklesIcon,
  UserGroupIcon,
  UserPlusIcon,
  VideoCameraIcon,
  ViewfinderCircleIcon,
} from '@heroicons/react/24/outline';

import type {IconType} from './Menu';

/** Every tool on the notes page: the launcher, the top bar and the search box all read this list. */
export type ToolId =
  | 'remember'
  | 'record'
  | 'scroll-capture'
  | 'captures'
  | 'camera'
  | 'bookmarks'
  | 'contacts'
  | 'drive'
  | 'calendar'
  | 'important'
  | 'flagged'
  | 'reminders'
  | 'assign'
  | 'org-chart'
  | 'process-flow'
  | 'assistant'
  | 'prompts'
  | 'rewrite'
  | 'refiner'
  | 'humanizer'
  | 'executive'
  | 'image-text'
  | 'assessment'
  | 'contract'
  | 'contract-v2'
  | 'truth';

export interface Tool {
  Icon: IconType;
  group: 'Capture' | 'Find' | 'People and planning' | 'Write with AI' | 'Read and check';
  hint: string;
  id: ToolId;
  label: string;
  /** Only the site's owner sees it */
  admin?: boolean;
  /** Shortcut, shown in the tooltip and the launcher */
  keys?: string;
  /** Other words people may look for it by */
  words?: string;
}

export const TOOL_GROUPS: Tool['group'][] = ['Capture', 'Find', 'People and planning', 'Write with AI', 'Read and check'];

export const TOOLS: Tool[] = [
  {id: 'remember', group: 'Capture', label: 'Remember', hint: 'Park a thought, picture or file for later', Icon: LightBulbIcon, words: 'idea quick capture park inbox'},
  {id: 'record', group: 'Capture', label: 'Record audio', hint: 'Record your microphone or computer sound', Icon: MicrophoneIcon, words: 'microphone voice meeting mp3'},
  {id: 'scroll-capture', group: 'Capture', label: 'Scroll capture', hint: 'Turn a long scrolling window into one PDF', Icon: ViewfinderCircleIcon, words: 'screenshot pdf screen'},
  {id: 'captures', group: 'Capture', label: 'Captures', hint: 'Scroll captures you saved', Icon: RectangleStackIcon, words: 'saved screenshots library'},
  {id: 'camera', group: 'Capture', label: 'Camera', hint: 'Live camera feed', Icon: VideoCameraIcon, admin: true, words: 'live feed video'},

  {id: 'bookmarks', group: 'Find', label: 'Bookmarks', hint: 'Links you saved', Icon: BookmarkIcon, words: 'links sites web'},
  {id: 'contacts', group: 'Find', label: 'Contacts', hint: 'People, phone numbers and emails', Icon: UserGroupIcon, words: 'people phone address book'},
  {id: 'drive', group: 'Find', label: 'Google Drive', hint: 'Browse and open your Drive files', Icon: CloudIcon, words: 'files documents'},
  {id: 'calendar', group: 'Find', label: 'Calendar', hint: 'Your Google Calendar', Icon: CalendarDaysIcon, words: 'events schedule meetings'},
  {id: 'important', group: 'Find', label: 'Important notes', hint: 'Notes with a tab marked important', Icon: ExclamationCircleIcon, words: 'priority'},
  {id: 'flagged', group: 'Find', label: 'Flagged notes', hint: 'Notes with a flagged tab', Icon: FlagIcon, words: 'key follow up'},
  {id: 'reminders', group: 'Find', label: 'Note reminders', hint: 'To-dos made from notes, as a list or board', Icon: BellAlertIcon, words: 'to do todo kanban email'},

  {id: 'assign', group: 'People and planning', label: 'Assign work', hint: 'Draft an email that hands work to someone', Icon: UserPlusIcon, words: 'delegate staff email'},
  {id: 'org-chart', group: 'People and planning', label: 'Org charts', hint: 'Who reports to whom, for your vendors and projects', Icon: BuildingOffice2Icon, words: 'organization people chart'},
  {id: 'process-flow', group: 'People and planning', label: 'Process flows', hint: 'Draw a process (opens in a new tab)', Icon: ShareIcon, words: 'diagram workflow map'},

  {id: 'assistant', group: 'Write with AI', label: 'AI assistant', hint: 'Chat with Gemini or ChatGPT', Icon: SparklesIcon, words: 'chat ask gemini openai gpt'},
  {id: 'prompts', group: 'Write with AI', label: 'Prompt library', hint: 'Your saved prompts, ready to copy', Icon: ChatBubbleBottomCenterTextIcon, keys: 'Alt P', words: 'saved prompts'},
  {id: 'rewrite', group: 'Write with AI', label: 'Rewrite', hint: 'Rewrite text for the person who will read it', Icon: PencilSquareIcon, words: 'reword tone email'},
  {id: 'refiner', group: 'Write with AI', label: 'Style refiner', hint: 'Fix logic and style, step by step', Icon: AdjustmentsHorizontalIcon, words: 'logic edit improve'},
  {id: 'humanizer', group: 'Write with AI', label: 'Humanizer', hint: 'Make AI-written text sound like a person', Icon: FaceSmileIcon, words: 'natural human'},
  {id: 'executive', group: 'Write with AI', label: 'Executive email', hint: 'Turn a draft into a short email for a busy reader', Icon: PresentationChartBarIcon, words: 'executive overview summary brief'},

  {id: 'image-text', group: 'Read and check', label: 'Image to text', hint: 'Copy text and tables out of a picture', Icon: PhotoIcon, words: 'image extraction ocr extract screenshot'},
  {id: 'assessment', group: 'Read and check', label: 'Document assessment', hint: 'Assess a PDF, Word or Excel file', Icon: ClipboardDocumentCheckIcon, words: 'review file'},
  {id: 'contract', group: 'Read and check', label: 'Contract review', hint: 'Assess redlines and comments in a contract', Icon: ScaleIcon, words: 'redline legal agreement'},
  {id: 'contract-v2', group: 'Read and check', label: 'Contract review v2', hint: 'The newer version, on its own page', Icon: DocumentMagnifyingGlassIcon, admin: true, words: 'redline legal agreement studio'},
  {id: 'truth', group: 'Read and check', label: 'Truth teller', hint: 'Find what a plan or argument is missing', Icon: ShieldCheckIcon, words: 'critique gaps check idea'},
];

export const toolById = (id: string) => TOOLS.find(tool => tool.id === id);

const PINS_KEY = 'NOTES_PINNED_TOOLS';
const DEFAULT_PINS: ToolId[] = ['bookmarks', 'remember', 'contacts', 'drive', 'prompts', 'process-flow', 'scroll-capture', 'captures'];

/** The tools kept in the top bar, in the order they were pinned (remembered in this browser). */
export function readPinnedTools(): ToolId[] {
  try {
    const saved = JSON.parse(localStorage.getItem(PINS_KEY) || 'null');
    if (Array.isArray(saved)) return saved.filter((id): id is ToolId => typeof id === 'string' && !!toolById(id));
  } catch {
    // unreadable or no storage: the usual ones
  }
  return DEFAULT_PINS;
}

export function savePinnedTools(ids: ToolId[]) {
  try {
    localStorage.setItem(PINS_KEY, JSON.stringify(ids));
  } catch {
    // storage unavailable
  }
}

/** Does a tool match what was typed? Every typed word has to appear somewhere in it. */
export function matchesTool(tool: Tool, query: string) {
  const hay = `${tool.label} ${tool.hint} ${tool.words || ''} ${tool.group}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every(word => hay.includes(word));
}
