import mongoose, {Document, Model, Schema, Types} from 'mongoose';

export interface IRememberFile {
  _id: Types.ObjectId;
  /** The file's bytes, in the GridFS "attachments" bucket. */
  gridId: Types.ObjectId;
  name: string;
  mime: string;
  size: number;
}

/** Something parked to sort later (see src/lib/remember.ts). */
export interface IRememberItem extends Document {
  userEmail: string;
  /** The phone's own id, so a retried upload finds the item instead of adding another. */
  clientId?: string | null;
  text: string;
  files: IRememberFile[];
  createdAt: Date;
  updatedAt: Date;
}

const RememberFileSchema = new Schema<IRememberFile>({
  gridId: {type: Schema.Types.ObjectId, required: true},
  name: {type: String, required: true},
  mime: {type: String, required: true},
  size: {type: Number, required: true},
});

const RememberItemSchema = new Schema<IRememberItem>(
  {
    userEmail: {type: String, required: true, index: true},
    clientId: {type: String, default: null},
    text: {type: String, default: ''},
    files: {type: [RememberFileSchema], default: []},
  },
  {timestamps: true},
);

RememberItemSchema.index({userEmail: 1, clientId: 1}, {unique: true, partialFilterExpression: {clientId: {$type: 'string'}}});

export default (mongoose.models.RememberItem as Model<IRememberItem>) || mongoose.model<IRememberItem>('RememberItem', RememberItemSchema);
