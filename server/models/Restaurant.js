import mongoose from 'mongoose';

const restaurantSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      default: 'Demo',
    },
    tagline: {
      type: String,
      trim: true,
      default: 'Freshly Crafted Comfort Food, Served at Your Table',
    },
    logoUrl: {
      type: String,
      trim: true,
      default: '',
    },
    currency: {
      type: String,
      default: 'INR',
      uppercase: true,
    },
    currencySymbol: {
      type: String,
      default: '₹',
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    address: {
      type: String,
      trim: true,
      default: '',
    },
    openingHours: {
      type: String,
      trim: true,
      default: '9:00 AM - 11:00 PM',
    },
    timezone: {
      type: String,
      trim: true,
      default: 'Asia/Kolkata',
    },
    sessionTimeoutMinutes: {
      type: Number,
      default: 120,
      min: 5,
      max: 1440,
    },
    isMenuVisible: {
      type: Boolean,
      default: true,
    },
    isAcceptingOrders: {
      type: Boolean,
      default: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    settings: {
      allowSpecialInstructions: {
        type: Boolean,
        default: true,
      },
      maxItemQuantity: {
        type: Number,
        default: 20,
        min: 1,
        max: 50,
      },
      maxOrderItems: {
        type: Number,
        default: 50,
        min: 1,
        max: 100,
      },
    },
  },
  {
    timestamps: true,
  }
);

export const Restaurant = mongoose.model('Restaurant', restaurantSchema);
