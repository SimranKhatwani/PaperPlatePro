/**
 * @file SUPER_ADMIN platform collection (isolated from the 27 tenant/business collections).
 * Necessary because platform administrators are not scoped to any tenant_id and must
 * never be mixed with tenant USER records.
 */
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const superAdminSchema = new mongoose.Schema(
  {
    super_admin_id: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    password_hash: {
      type: String,
      required: true,
      select: false,
    },
    status: {
      type: String,
      required: true,
      enum: ['ACTIVE', 'INACTIVE'],
      default: 'ACTIVE',
      uppercase: true,
      trim: true,
    },
    last_login_at: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'super_admins',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        delete ret.password_hash;
        delete ret._id;
        return ret;
      },
    },
    toObject: {
      transform(_doc, ret) {
        delete ret.password_hash;
        return ret;
      },
    },
  }
);

superAdminSchema.methods.comparePassword = async function comparePassword(plainText) {
  return bcrypt.compare(plainText, this.password_hash);
};

export const SuperAdmin = mongoose.model('SuperAdmin', superAdminSchema);
