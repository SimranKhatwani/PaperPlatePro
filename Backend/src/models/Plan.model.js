/** @file PLAN collection — SaaS subscription plans defining branch_limit and user_limit. */
import mongoose from 'mongoose';

const planSchema = new mongoose.Schema(
  {
    plan_id: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    plan_name: {
      type: String,
      required: true,
      trim: true,
    },
    branch_limit: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'branch_limit must be an integer',
      },
    },
    user_limit: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'user_limit must be an integer',
      },
    },
    price: {
      type: mongoose.Schema.Types.Decimal128,
      required: true,
      default: () => mongoose.Types.Decimal128.fromString('0.00'),
    },
    billing_cycle: {
      type: String,
      required: true,
      enum: ['MONTHLY', 'QUARTERLY', 'YEARLY'],
      uppercase: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    features: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      required: true,
      enum: ['ACTIVE', 'INACTIVE'],
      default: 'ACTIVE',
      uppercase: true,
      trim: true,
      index: true,
    },
  },
  {
    collection: 'plans',
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        if (ret.price != null) {
          ret.price = Number(ret.price.toString());
        }
        delete ret._id;
        return ret;
      },
    },
    toObject: {
      transform(_doc, ret) {
        if (ret.price != null) {
          ret.price = Number(ret.price.toString());
        }
        return ret;
      },
    },
  }
);

export const Plan = mongoose.model('Plan', planSchema);
