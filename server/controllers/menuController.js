import mongoose from 'mongoose';
import { Category } from '../models/Category.js';
import { MenuItem } from '../models/MenuItem.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getCategories = asyncHandler(async (_req, res) => {
  const categories = await Category.find({ isActive: true })
    .sort({ displayOrder: 1, name: 1 })
    .lean();

  res.status(200).json({
    success: true,
    count: categories.length,
    data: categories.map((cat) => ({
      id: String(cat._id),
      name: cat.name,
      slug: cat.slug,
      description: cat.description,
      displayOrder: cat.displayOrder,
    })),
  });
});

export const getMenuItems = asyncHandler(async (req, res) => {
  const { category, dietaryType, search, availableOnly, page = '1', limit = '50' } = req.query;

  const filter = { isActive: true };

  if (category && category !== 'all') {
    if (mongoose.Types.ObjectId.isValid(category)) {
      filter.category = category;
    } else {
      const matchedCategory = await Category.findOne({ slug: String(category).toLowerCase(), isActive: true }).lean();
      if (!matchedCategory) {
        return res.status(200).json({
          success: true,
          count: 0,
          pagination: { page: 1, limit: 50, total: 0, totalPages: 0 },
          data: [],
        });
      }
      filter.category = matchedCategory._id;
    }
  }

  if (dietaryType && ['veg', 'non-veg'].includes(String(dietaryType))) {
    filter.dietaryType = String(dietaryType);
  }

  if (availableOnly === 'true') {
    filter.isAvailable = true;
  }

  if (search && String(search).trim()) {
    const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [{ name: regex }, { description: regex }];
  }

  const parsedPage = Math.max(1, Number.parseInt(page, 10) || 1);
  const parsedLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 50));
  const skip = (parsedPage - 1) * parsedLimit;

  const [items, total] = await Promise.all([
    MenuItem.find(filter)
      .populate('category', 'name slug displayOrder')
      .sort({ displayOrder: 1, name: 1 })
      .skip(skip)
      .limit(parsedLimit)
      .lean(),
    MenuItem.countDocuments(filter),
  ]);

  if (!items) {
    throw new ApiError(500, 'Failed to fetch menu items.');
  }

  res.status(200).json({
    success: true,
    count: items.length,
    pagination: {
      page: parsedPage,
      limit: parsedLimit,
      total,
      totalPages: Math.ceil(total / parsedLimit),
    },
    data: items.map((item) => ({
      id: String(item._id),
      name: item.name,
      slug: item.slug,
      description: item.description,
      imageUrl: item.imageUrl,
      pricePaise: item.pricePaise,
      price: Number((item.pricePaise / 100).toFixed(2)),
      dietaryType: item.dietaryType,
      isAvailable: item.isAvailable,
      category: item.category
        ? {
            id: String(item.category._id),
            name: item.category.name,
            slug: item.category.slug,
          }
        : null,
    })),
  });
});
