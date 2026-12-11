import mongoose from 'mongoose';

const orderItemSchema = new mongoose.Schema(
  {
    menuItem: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MenuItem',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    dietaryType: {
      type: String,
      enum: ['veg', 'non-veg'],
      required: true,
    },
    unitPricePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'unitPricePaise must be an integer',
      },
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      max: 20,
      validate: {
        validator: Number.isInteger,
        message: 'quantity must be an integer',
      },
    },
    subtotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'subtotalPaise must be an integer',
      },
    },
    specialInstructions: {
      type: String,
      trim: true,
      maxlength: 250,
      default: '',
    },
  },
  {
    _id: false,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

orderItemSchema.virtual('unitPrice').get(function () {
  return Number((this.unitPricePaise / 100).toFixed(2));
});

orderItemSchema.virtual('subtotal').get(function () {
  return Number((this.subtotalPaise / 100).toFixed(2));
});

const orderSchema = new mongoose.Schema(
  {
    orderNumber: {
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
    tableSessionId: {
      type: String,
      default: null,
      index: true,
    },
    items: {
      type: [orderItemSchema],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Order must contain at least one item',
      },
    },
    subtotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'subtotalPaise must be an integer',
      },
    },
    totalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'totalPaise must be an integer',
      },
    },
    customerName: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },
    specialInstructions: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    orderStatus: {
      type: String,
      enum: ['new', 'accepted', 'preparing', 'ready', 'served', 'cancelled'],
      default: 'new',
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: ['pending', 'paid', 'failed', 'refunded'],
      default: 'pending',
      index: true,
    },
    paymentReference: {
      type: String,
      default: null,
    },
    paidAt: {
      type: Date,
      default: null,
      index: true,
    },
    clientRequestId: {
      type: String,
      default: undefined,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

orderSchema.virtual('subtotal').get(function () {
  return Number((this.subtotalPaise / 100).toFixed(2));
});

orderSchema.virtual('total').get(function () {
  return Number((this.totalPaise / 100).toFixed(2));
});

orderSchema.index({ table: 1, createdAt: -1 });
orderSchema.index({ paymentStatus: 1, orderStatus: 1, createdAt: -1 });
orderSchema.index({ orderStatus: 1, createdAt: -1 });
orderSchema.index(
  { clientRequestId: 1 },
  { unique: true, partialFilterExpression: { clientRequestId: { $type: 'string' } } }
);

export const Order = mongoose.model('Order', orderSchema);
