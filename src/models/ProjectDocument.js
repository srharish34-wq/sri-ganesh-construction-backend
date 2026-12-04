import mongoose from 'mongoose';

const { Schema } = mongoose;

export const DOCUMENT_CATEGORIES = ['contract', 'plan', 'drawing', 'permit', 'approval', 'design', 'invoice', 'other'];

const schema = new Schema(
  {
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    category: { type: String, enum: DOCUMENT_CATEGORIES, default: 'other' },
    kind: { type: String, enum: ['pdf', 'image'], required: true },
    cloudinary: {
      publicId: { type: String, required: true },
      resourceType: { type: String, enum: ['raw', 'image'], required: true },
      format: String,
      bytes: { type: Number, min: 0 },
    },
    // Shared with the customer by default. The CEO can switch it off.
    isCustomerVisible: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    deletedAt: Date,
    deletedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

schema.index({ 'cloudinary.publicId': 1 }, { unique: true });
schema.index({ project: 1, isDeleted: 1, createdAt: -1 });
schema.index({ project: 1, isCustomerVisible: 1, isDeleted: 1, createdAt: -1 });

schema.set('toJSON', { transform: (_d, ret) => { delete ret.__v; return ret; } });

export default mongoose.model('ProjectDocument', schema);