import mongoose, {Document, Model, Schema} from 'mongoose';

/**
 * One person's box on an org chart. People linked to a staff entry (their People-notebook page)
 * keep role and details on that entry too, so every chart and their page agree; the copy here
 * is what unlinked people use, and a fallback.
 */
export interface IOrgChartPerson {
  id: string;
  name: string;
  role: string;
  managerId: string | null;
  bundles: string[];
  lobs: string[];
  workload: string[];
  comments: string;
  /** An empty box holding a spot (open role / future hire) */
  placeholder: boolean;
  engagement: '' | 'full-time' | 'rotation';
  staffId: mongoose.Types.ObjectId | null;
}

export interface IOrgChart extends Document {
  userEmail: string;
  name: string;
  people: IOrgChartPerson[];
  createdAt: Date;
  updatedAt: Date;
}

const PersonSchema = new Schema<IOrgChartPerson>(
  {
    id: {type: String, required: true},
    name: {type: String, default: '', maxlength: 120},
    role: {type: String, default: '', maxlength: 120},
    managerId: {type: String, default: null},
    bundles: {type: [String], default: []},
    lobs: {type: [String], default: []},
    workload: {type: [String], default: []},
    comments: {type: String, default: '', maxlength: 4000},
    placeholder: {type: Boolean, default: false},
    engagement: {type: String, enum: ['', 'full-time', 'rotation'], default: ''},
    staffId: {type: Schema.Types.ObjectId, ref: 'Staff', default: null},
  },
  {_id: false},
);

const OrgChartSchema = new Schema<IOrgChart>(
  {
    userEmail: {type: String, required: true, index: true},
    name: {type: String, required: true, trim: true, maxlength: 120},
    people: {type: [PersonSchema], default: []},
  },
  {timestamps: true},
);

export default (mongoose.models.OrgChart as Model<IOrgChart>) || mongoose.model<IOrgChart>('OrgChart', OrgChartSchema);
