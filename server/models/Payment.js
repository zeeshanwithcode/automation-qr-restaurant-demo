import mongoose from 'mongoose';

const refundRecordSchema = new mongoose.Schema(
  {
    refundId: { type: String, required: true },
    providerRefundId: { type: String, default: null },
    amountPaise: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: ['PENDING', 'PROCESSED', 'FAILED'],
      default: 'PENDING',
    },
    reason: { type: String, default: '' },
    initiatedBy: { type: String, default: '' },
    processedAt: { type: Date, default: null },
  },
  { _id: false, timestamps: true }
);

const paymentSchema = new mongoose.Schema(
  {
    paymentId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    tableSession: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TableSession',
      required: true,
      index: true,
    },
    tableSessionToken: {
      type: String,
      required: true,
      index: true,
    },
    table: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Table',
      required: true,
    },
    tableNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    provider: {
      type: String,
      enum: ['razorpay', 'mock', 'cash_owner'],
      default: 'razorpay',
    },
    mode: {
      type: String,
      enum: ['mock', 'test', 'live'],
      default: 'mock',
      index: true,
    },
    isMock: {
      type: Boolean,
      default: false,
      index: true,
    },
    razorpayOrderId: {
      type: String,
      default: undefined,
    },
    razorpayPaymentId: {
      type: String,
      default: undefined,
    },
    razorpayQrId: {
      type: String,
      default: undefined,
    },
    razorpayQrImageUrl: {
      type: String,
      default: null,
    },
    qrStatus: {
      type: String,
      enum: ['ACTIVE', 'CREDITED', 'CLOSED', 'EXPIRED', null],
      default: null,
    },
    qrExpiresAt: {
      type: Date,
      default: null,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'amountPaise must be an integer',
      },
    },
    refundedAmountPaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    refunds: {
      type: [refundRecordSchema],
      default: [],
    },
    currency: {
      type: String,
      default: 'INR',
      uppercase: true,
    },
    paymentStatus: {
      type: String,
      enum: [
        'CREATED',
        'PENDING',
        'AUTHORIZED',
        'CAPTURED',
        'PAID',
        'FAILED',
        'CANCELLED',
        'EXPIRED',
        'REFUNDED',
        'PARTIALLY_REFUNDED',
      ],
      default: 'CREATED',
      index: true,
    },
    coveredOrderIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Order',
      },
    ],
    paymentMethod: {
      type: String,
      default: null,
    },
    webhookEventIds: {
      type: [String],
      default: [],
    },
    clientRequestId: {
      type: String,
      default: undefined,
    },
    failureReason: {
      type: String,
      default: null,
    },
    expiresAt: {
      type: Date,
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    recordedByOwner: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

paymentSchema.index(
  { razorpayOrderId: 1 },
  { unique: true, partialFilterExpression: { razorpayOrderId: { $type: 'string' } } }
);
paymentSchema.index(
  { razorpayPaymentId: 1 },
  { unique: true, partialFilterExpression: { razorpayPaymentId: { $type: 'string' } } }
);
paymentSchema.index(
  { razorpayQrId: 1 },
  { unique: true, partialFilterExpression: { razorpayQrId: { $type: 'string' } } }
);
paymentSchema.index(
  { clientRequestId: 1 },
  { unique: true, partialFilterExpression: { clientRequestId: { $type: 'string' } } }
);
paymentSchema.index({ webhookEventIds: 1 });

export const Payment = mongoose.model('Payment', paymentSchema);
