import mongoose, {Document, Model, Schema} from 'mongoose';

/** Your task categories (the tabs across the task list), in order. Without one, the four built-in ones are used. */
export interface ITaskCategorySettings extends Document {
  userEmail: string;
  items: {key: string; label: string; short: string; color: string}[];
  createdAt: Date;
  updatedAt: Date;
}

const TaskCategorySettingsSchema = new Schema<ITaskCategorySettings>(
  {
    userEmail: {type: String, required: true, unique: true, index: true},
    items: [
      {
        _id: false,
        key: {type: String, required: true, maxlength: 40},
        label: {type: String, required: true, trim: true, maxlength: 40},
        short: {type: String, default: '', trim: true, maxlength: 40},
        color: {type: String, default: '#64748b', maxlength: 9},
      },
    ],
  },
  {timestamps: true},
);

export default (mongoose.models.TaskCategorySettings as Model<ITaskCategorySettings>) ||
  mongoose.model<ITaskCategorySettings>('TaskCategorySettings', TaskCategorySettingsSchema);
