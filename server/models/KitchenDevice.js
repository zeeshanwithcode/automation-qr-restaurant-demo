import mongoose from 'mongoose';

const kitchenDeviceSchema = new mongoose.Schema(
  {
    deviceName: {
      type: String,
      required: true,
      trim: true,
      default: 'Main Kitchen Display',
    },
    deviceTokenHash: {
      type: String,
      default: undefined,
    },
    pairingCode: {
      type: String,
      default: null,
      index: true,
    },
    pairingCodeExpiresAt: {
      type: Date,
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    lastSeenAt: {
      type: Date,
      default: Date.now,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    authorizedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Owner',
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

kitchenDeviceSchema.index(
  { deviceTokenHash: 1 },
  { unique: true, partialFilterExpression: { deviceTokenHash: { $type: 'string' } } }
);

export const KitchenDevice = mongoose.model('KitchenDevice', kitchenDeviceSchema);
