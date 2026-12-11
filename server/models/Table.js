import mongoose from 'mongoose';

const tableSchema = new mongoose.Schema(
  {
    tableNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      unique: true,
    },
    qrToken: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    qrUrl: {
      type: String,
      required: true,
      trim: true,
    },
    capacity: {
      type: Number,
      default: 4,
      min: 1,
      max: 30,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

export const Table = mongoose.model('Table', tableSchema);
