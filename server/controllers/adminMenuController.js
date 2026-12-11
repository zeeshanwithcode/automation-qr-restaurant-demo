import mongoose from 'mongoose';
import crypto from 'crypto';
import { MenuItem } from '../models/MenuItem.js';
import { Category } from '../models/Category.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logAuditEvent } from '../services/auditService.js';

const toSlug = (name) =>
  String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const listAdminMenu = asyncHandler(async (req, res) => {
  const { search = '', category = 'all', availability = 'all' } = req.query;
  const filter = {};

  if (category && category !== 'all' && mongoose.Types.ObjectId.isValid(category)) {
    filter.category = category;
  }
  if (availability === 'available') {
    filter.isAvailable = true;
  } else if (availability === 'unavailable') {
    filter.isAvailable = false;
  }
  if (search && String(search).trim()) {
    const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [{ name: new RegExp(escaped, 'i') }, { description: new RegExp(escaped, 'i') }];
  }

  const items = await MenuItem.find(filter)
    .populate('category', 'name slug')
    .sort({ displayOrder: 1, createdAt: -1 })
    .lean();

  res.status(200).json({
    success: true,
    data: items.map((item) => ({
      id: String(item._id),
      name: item.name,
      slug: item.slug,
      description: item.description,
      imageUrl: item.imageUrl,
      pricePaise: item.pricePaise,
      priceInr: Number((item.pricePaise / 100).toFixed(2)),
      dietaryType: item.dietaryType,
      isAvailable: item.isAvailable,
      isActive: item.isActive,
      displayOrder: item.displayOrder,
      category: item.category
        ? { id: String(item.category._id), name: item.category.name, slug: item.category.slug }
        : null,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    })),
  });
});

export const createAdminMenuItem = asyncHandler(async (req, res) => {
  const { name, description, priceInr, categoryId, imageUrl, dietaryType, isAvailable, isActive, displayOrder } =
    req.body;

  const category = await Category.findById(categoryId);
  if (!category) {
    throw new ApiError(400, 'Selected category does not exist.');
  }

  const baseSlug = toSlug(name) || 'item';
  const existingSlug = await MenuItem.findOne({ slug: baseSlug }).lean();
  const slug = existingSlug ? `${baseSlug}-${crypto.randomBytes(2).toString('hex')}` : baseSlug;

  const item = await MenuItem.create({
    name,
    slug,
    description,
    pricePaise: Math.round(priceInr * 100),
    category: category._id,
    imageUrl,
    dietaryType,
    isAvailable,
    isActive,
    displayOrder,
  });

  await logAuditEvent({
    action: 'menu.item_created',
    actorEmail: req.owner.email,
    resourceType: 'MenuItem',
    resourceId: item._id,
    status: 'success',
    details: `Created menu item "${item.name}" (${item.pricePaise} paise)`,
    req,
  });

  res.status(201).json({
    success: true,
    data: { id: String(item._id), name: item.name },
  });
});

export const updateAdminMenuItem = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid menu item ID.');
  }

  const item = await MenuItem.findById(id);
  if (!item) {
    throw new ApiError(404, 'Menu item not found.');
  }

  const { name, description, priceInr, categoryId, imageUrl, dietaryType, isAvailable, isActive, displayOrder } =
    req.body;

  if (categoryId !== undefined) {
    const category = await Category.findById(categoryId);
    if (!category) {
      throw new ApiError(400, 'Selected category does not exist.');
    }
    item.category = category._id;
  }

  if (name !== undefined) item.name = name;
  if (description !== undefined) item.description = description;
  if (priceInr !== undefined) item.pricePaise = Math.round(priceInr * 100);
  if (imageUrl !== undefined) item.imageUrl = imageUrl;
  if (dietaryType !== undefined) item.dietaryType = dietaryType;
  if (isAvailable !== undefined) item.isAvailable = isAvailable;
  if (isActive !== undefined) item.isActive = isActive;
  if (displayOrder !== undefined) item.displayOrder = displayOrder;

  await item.save();

  await logAuditEvent({
    action: 'menu.item_updated',
    actorEmail: req.owner.email,
    resourceType: 'MenuItem',
    resourceId: item._id,
    status: 'success',
    details: `Updated menu item "${item.name}"`,
    req,
  });

  res.status(200).json({
    success: true,
    data: { id: String(item._id), name: item.name, isAvailable: item.isAvailable },
  });
});

export const deleteAdminMenuItem = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid menu item ID.');
  }

  const item = await MenuItem.findByIdAndDelete(id);
  if (!item) {
    throw new ApiError(404, 'Menu item not found.');
  }

  await logAuditEvent({
    action: 'menu.item_deleted',
    actorEmail: req.owner.email,
    resourceType: 'MenuItem',
    resourceId: item._id,
    status: 'success',
    details: `Deleted menu item "${item.name}"`,
    req,
  });

  res.status(200).json({
    success: true,
    message: 'Menu item deleted.',
  });
});
