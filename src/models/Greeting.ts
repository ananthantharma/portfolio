/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose, {Model, Schema} from 'mongoose';

const model = (name: string, schema: Schema): Model<any> => mongoose.models[name] || mongoose.model(name, schema);

/** Someone who gets birthday or holiday messages (or a child whose parent does). */
export const GreetingPerson = model(
  'GreetingPerson',
  new Schema(
    {
      userEmail: {type: String, required: true, index: true},
      name: {type: String, required: true},
      nickname: {type: String, default: ''},
      contact: {type: String, default: ''},
      month: {type: Number, default: 0},
      day: {type: Number, default: 0},
      isChild: {type: Boolean, default: false},
      note: {type: String, default: ''},
      removed: {type: Boolean, default: false},
      holidays: {type: [String], default: []},
    },
    {timestamps: true, collection: 'greeting_people'},
  ),
);

export const GreetingHoliday = model(
  'GreetingHoliday',
  new Schema(
    {
      userEmail: {type: String, required: true, index: true},
      name: {type: String, required: true},
      date: {type: String, required: true},
      repeats: {type: Boolean, default: false},
      sample: {type: String, default: ''},
    },
    {timestamps: true, collection: 'greeting_holidays'},
  ),
);

/**
 * Message log. The id is owner|date|contact, so a contact can only be claimed once a day:
 * the database refuses the second insert, whoever sends it.
 */
export const GreetingSent = model(
  'GreetingSent',
  new Schema(
    {
      _id: {type: String, required: true},
      userEmail: {type: String, required: true, index: true},
      date: {type: String, required: true},
      contact: {type: String, required: true},
      occasion: {type: String, default: ''},
      text: {type: String, required: true},
      status: {type: String, enum: ['sending', 'sent', 'failed', 'already_wished'], default: 'sending'},
      detail: {type: String, default: ''},
    },
    {timestamps: true, collection: 'greeting_sent'},
  ),
);

/** One per owner: the phone's contact names (for the picker) and the on/off switch. */
export const GreetingSettings = model(
  'GreetingSettings',
  new Schema(
    {
      userEmail: {type: String, required: true, index: true},
      contacts: {type: [String], default: []},
      paused: {type: Boolean, default: false},
    },
    {timestamps: true, collection: 'greeting_settings'},
  ),
);
