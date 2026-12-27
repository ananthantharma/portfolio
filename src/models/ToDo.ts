import mongoose, {Document, Model, Schema} from 'mongoose';

import {dueForStore} from '@/lib/taskDay';

import {INotePage} from './NotePage';

export interface IToDo extends Document {
  sourcePageId?: string | INotePage;
  vendorSectionId?: mongoose.Types.ObjectId | null; // vendor (a section in a vendor notebook) this task belongs to
  alsoLinkedTo?: mongoose.Types.ObjectId[]; // more vendors, projects or people; vendorSectionId is the main one (it groups the task)
  tabId?: string;
  tabName?: string;
  title: string;
  priority: 'High' | 'Medium' | 'Low' | 'None';
  dueDate: Date;
  category?: string;
  notes?: string;
  isCompleted: boolean;
  status?: string;
  subtasks?: {
    _id?: string;
    title: string;
    isCompleted: boolean;
  }[];
  estimatedTime?: number;
  aiGenerated?: boolean;
  aiContext?: string;
  tags?: string[];
  hasNeonBorder?: boolean;
  neonColor?: 'red' | 'blue' | 'green' | null;
  /** Colour code chosen in the task lists */
  color?: string | null;
  isMinimized?: boolean;
  // Sidebar category tab; tasks without one count as work
  bucket?: string | null; // category key: built in or one you added
  assignedTo?: {staffId?: mongoose.Types.ObjectId | null; name: string; email?: string} | null; // who you handed it to
  emailSubject?: string; // subject line of the source email chain, for searching Outlook
  hasPage?: boolean; // its private page (TaskPage) has content
  taskGroupId?: mongoose.Types.ObjectId | null; // user-made group for tasks not linked to a project or vendor
  completedAt?: Date | null; // when the task was last marked complete (Done is sorted by this)
  order?: number;
  attachments?: {
    name: string;
    type: string;
    fileId?: string;
    data?: string;
    webViewLink?: string;
    storageType?: 'local' | 'drive' | 'blob';
    size: number;
  }[];
  userEmail?: string;
  isArchived?: boolean;
  isTemplate?: boolean;
  recurrence?: {
    freq: 'none' | 'daily' | 'weekly' | 'monthly' | 'weekdays';
    interval?: number;
  } | null;
  blockedBy?: string[];
  actualMinutes?: number;
  createdAt: Date;
  updatedAt: Date;
}

const ToDoSchema = new Schema<IToDo>(
  {
    userEmail: {
      type: String,
      required: true,
    },
    sourcePageId: {type: Schema.Types.ObjectId, ref: 'NotePage', required: false},
    vendorSectionId: {type: Schema.Types.ObjectId, ref: 'NoteSection', default: null},
    alsoLinkedTo: {type: [{type: Schema.Types.ObjectId, ref: 'NoteSection'}], default: []},
    tabId: {type: String, required: false}, // ID of the tab within the page
    tabName: {type: String, required: false}, // Name of the tab for display/fallback
    title: {type: String, required: true},
    priority: {
      type: String,
      enum: ['High', 'Medium', 'Low', 'None'],
      default: 'None',
    },
    dueDate: {type: Date, default: null, set: dueForStore},
    category: {type: String},
    notes: {type: String},
    isCompleted: {type: Boolean, default: false},
    status: {
      type: String,
      default: 'todo',
    },
    hasNeonBorder: {type: Boolean, default: false},
    neonColor: {
      type: String,
      enum: ['red', 'blue', 'green', null],
      default: null,
    },
    color: {
      type: String,
      enum: ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', null],
      default: null,
    },
    isMinimized: {type: Boolean, default: false},
    order: {type: Number, default: 0},
    subtasks: [
      {
        title: {type: String, required: true},
        isCompleted: {type: Boolean, default: false},
      },
    ],
    estimatedTime: {type: Number}, // In minutes
    aiGenerated: {type: Boolean, default: false},
    aiContext: {type: String},
    tags: [{type: String}],
    attachments: [
      {
        name: {type: String, required: true},
        type: {type: String, required: true},
        fileId: {type: String, required: false}, // Made optional
        data: {type: String, required: false}, // Added for base64 storage
        webViewLink: {type: String, required: false}, // Google Drive Link
        storageType: {
          type: String,
          enum: ['local', 'drive', 'blob'],
          default: 'local',
        },
        size: {type: Number, required: true},
      },
    ],
    isArchived: {type: Boolean, default: false},
    isTemplate: {type: Boolean, default: false},
    recurrence: {
      freq: {type: String, enum: ['none', 'daily', 'weekly', 'monthly', 'weekdays'], default: 'none'},
      interval: {type: Number, default: 1},
    },
    blockedBy: [{type: Schema.Types.ObjectId, ref: 'ToDo'}],
    actualMinutes: {type: Number, default: 0},
    // 'work', 'personal-short', 'personal-long', 'career' or a category you added (TaskCategorySettings)
    bucket: {type: String, default: null, maxlength: 40},
    // A snapshot, so the task still shows the name if the person is later removed from your staff list
    assignedTo: {
      type: new Schema({staffId: {type: Schema.Types.ObjectId, ref: 'Staff', default: null}, name: {type: String, trim: true}, email: {type: String, default: '', trim: true}}, {_id: false}),
      default: null,
    },
    completedAt: {type: Date, default: null},
    taskGroupId: {type: Schema.Types.ObjectId, ref: 'TaskGroup', default: null},
    emailSubject: {type: String, default: '', trim: true, maxlength: 500},
    hasPage: {type: Boolean, default: false},
  },
  {timestamps: true},
);

// Compound indexes for the badge-counting queries used on every navigation
ToDoSchema.index({userEmail: 1, isCompleted: 1, sourcePageId: 1}); // active todos per page
ToDoSchema.index({userEmail: 1, sourcePageId: 1});                  // todos lookup by page

export default (mongoose.models.ToDo as Model<IToDo>) || mongoose.model<IToDo>('ToDo', ToDoSchema);

// The note a task belongs to; someone else's drops out
export const ownNote = (userEmail: string) => ({path: 'sourcePageId', select: 'title', match: {userEmail}});

// Populates a task's vendors (the main one and any others) with just what the pills need; foreign sections drop out
export const VENDOR_POPULATE = (userEmail: string) => [
  {path: 'vendorSectionId', select: 'name categoryId', match: {userEmail}},
  {path: 'alsoLinkedTo', select: 'name categoryId', match: {userEmail}},
];

/** Clean a client's list of extra links: valid ids, no repeats, not the main one, at most 20. */
export function cleanExtraLinks(value: unknown, main: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const mainId = main ? String((main as {_id?: unknown})._id || main) : '';
  const out: string[] = [];
  for (const v of value) {
    const id = String((v as {_id?: unknown})?._id || v || '');
    if (mongoose.isValidObjectId(id) && id !== mainId && !out.includes(id)) out.push(id);
  }
  return out.slice(0, 20);
}
