import mongoose, {Document, Model, Schema} from 'mongoose';

export interface IInvoice extends Document {
  userEmail: string;
  vendorName?: string;
  vendorAddress?: string;
  date?: Date;
  dueDate?: Date;
  amount?: number;
  currency?: string;
  tax?: number;
  description?: string;
  gstNumber?: string;
  category?: string;
  /** Older invoices: the whole picture as a data URL. New ones keep the picture in Google Drive. */
  imageUrl?: string;
  /** A small JPEG preview (data URL) for lists */
  thumb?: string;
  /** The original picture in the uploader's Google Drive */
  drive?: {id: string; name?: string; mimeType?: string; webViewLink?: string};
  status: 'Paid' | 'Pending' | 'Overdue';
  createdAt: Date;
  updatedAt: Date;
}

const InvoiceSchema = new Schema<IInvoice>(
  {
    userEmail: {type: String, required: true, index: true},
    vendorName: {type: String},
    vendorAddress: {type: String},
    date: {type: Date},
    dueDate: {type: Date},
    amount: {type: Number},
    currency: {type: String, default: 'CAD'},
    tax: {type: Number},
    description: {type: String},
    gstNumber: {type: String},
    category: {type: String},
    imageUrl: {type: String},
    thumb: {type: String},
    drive: {
      type: new Schema({id: String, name: String, mimeType: String, webViewLink: String}, {_id: false}),
      default: undefined,
    },
    status: {
      type: String,
      enum: ['Paid', 'Pending', 'Overdue'],
      default: 'Pending',
    },
  },
  {timestamps: true},
);

// Lists are newest first for an owner, and filtered by year
InvoiceSchema.index({userEmail: 1, date: -1, createdAt: -1});

export default (mongoose.models.Invoice as Model<IInvoice>) || mongoose.model<IInvoice>('Invoice', InvoiceSchema);
