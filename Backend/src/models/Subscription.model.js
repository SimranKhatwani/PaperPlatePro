/** @file SUBSCRIPTION collection — Links a tenant to a plan with validity dates and status. */
import mongoose from 'mongoose';

const subscriptionSchema = new mongoose.Schema(
  {
    subscription_id: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    tenant_id: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    plan_id: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    start_date: {
      type: Date,
      required: true,
    },
    end_date: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      required: true,
      enum: ['ACTIVE', 'EXPIRED', 'CANCELLED', 'PENDING'],
      default: 'ACTIVE',
      uppercase: true,
      trim: true,
    },
    payment_status: {
      type: String,
      required: true,
      enum: ['PAID', 'PENDING', 'UNPAID'],
      default: 'PENDING',
      uppercase: true,
      trim: true,
    },
  },
  {
    collection: 'subscriptions',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        delete ret._id;
        return ret;
      },
    },
  }
);

subscriptionSchema.index({ tenant_id: 1, status: 1 });
subscriptionSchema.index({ tenant_id: 1, end_date: -1 });

export const Subscription = mongoose.model('Subscription', subscriptionSchema);
