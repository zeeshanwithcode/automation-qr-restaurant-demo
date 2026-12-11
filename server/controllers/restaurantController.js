import { Restaurant } from '../models/Restaurant.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getRestaurantInfo = asyncHandler(async (_req, res) => {
  const restaurant = await Restaurant.findOne({ isActive: true }).lean();
  if (!restaurant) {
    throw new ApiError(404, 'Restaurant configuration not found. Please run the database seed script.');
  }

  res.status(200).json({
    success: true,
    data: {
      id: String(restaurant._id),
      name: restaurant.name,
      tagline: restaurant.tagline,
      logoUrl: restaurant.logoUrl,
      currency: restaurant.currency,
      currencySymbol: restaurant.currencySymbol,
      settings: restaurant.settings,
    },
  });
});
