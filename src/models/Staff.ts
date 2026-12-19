import mongoose, {Document, Model, Schema} from 'mongoose';

/** Someone you hand work to; kept so the Assign work window remembers them. People pages link one each. */
export interface IStaff extends Document {
  userEmail: string;
  name: string;
  email?: string;
  role?: string;
  sectionId?: mongoose.Types.ObjectId | null; // their page in a People notebook, if they have one
  hidden?: boolean; // left out of "Assigned to" (people with a page can't be deleted while it exists, so they're hidden)
  /** Org-chart details, shared by every chart they're on and shown on their People page */
  org?: {bundles: string[]; lobs: string[]; workload: string[]; comments: string; engagement?: '' | 'full-time' | 'rotation'; updatedAt?: Date | null};
  createdAt: Date;
  updatedAt: Date;
}

const StaffSchema = new Schema<IStaff>(
  {
    userEmail: {type: String, required: true, index: true},
    name: {type: String, required: true, trim: true, maxlength: 120},
    email: {type: String, default: '', trim: true, maxlength: 200},
    role: {type: String, default: '', trim: true, maxlength: 120},
    sectionId: {type: Schema.Types.ObjectId, ref: 'NoteSection', default: null},
    hidden: {type: Boolean, default: false},
    org: {
      type: new Schema(
        {
          bundles: {type: [String], default: []},
          lobs: {type: [String], default: []},
          workload: {type: [String], default: []},
          comments: {type: String, default: '', maxlength: 4000},
          engagement: {type: String, enum: ['', 'full-time', 'rotation'], default: ''},
          updatedAt: {type: Date, default: null},
        },
        {_id: false},
      ),
      default: undefined,
    },
  },
  {timestamps: true},
);

export default (mongoose.models.Staff as Model<IStaff>) || mongoose.model<IStaff>('Staff', StaffSchema);
