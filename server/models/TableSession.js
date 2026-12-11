import mongoose from 'mongoose';

const tableSessionSchema = new mongoose.Schema(
  {
    sessionToken: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    table: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Table',
      required: true,
      index: true,
    },
    tableNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    status: {
      type: String,
      enum: [
        'ACTIVE',
        'PAYMENT_PENDING',
        'SETTLED',
        'EXPIRED',
        'EXPIRED_PENDING_PAYMENT',
        'CLOSED',
        // Legacy Phase 1/2 values preserved for backward compatibility
        'active',
        'expired',
      ],
      default: 'ACTIVE',
      index: true,
    },
    startedAt: {
      type: Date,
      default: Date.now,
    },
    lastActivityAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
    expiredAt: {
      type: Date,
      default: null,
    },
    closedAt: {
      type: Date,
      default: null,
    },
    expiredReason: {
      type: String,
      enum: ['payment_completed', 'timeout', 'timeout_with_unpaid_balance', 'manual', 'settled_and_served', null],
      default: null,
    },
    totalOrderAmountPaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    amountPaidPaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    outstandingBalancePaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    paidOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

tableSessionSchema.index({ table: 1, status: 1 });

export const TableSession = mongoose.model('TableSession', tableSessionSchema);
