import mongoose from 'mongoose';
import crypto from 'crypto';
import { Category } from '../models/Category.js';
import { MenuItem } from '../models/MenuItem.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { logAuditEvent } from '../services/auditService.js';

const toSlug = (name) =>
  String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const listAdminCategories = asyncHandler(async (_req, res) => {
  const [categories, itemCounts] = await Promise.all([
    Category.find().sort({ displayOrder: 1, name: 1 }).lean(),
    MenuItem.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }]),
  ]);

  const countMap = new Map(itemCounts.map((c) => [String(c._id), c.count]));

  res.status(200).json({
    success: true,
    data: categories.map((cat) => ({
      id: String(cat._id),
      name: cat.name,
      slug: cat.slug,
      description: cat.description,
      displayOrder: cat.displayOrder,
      isActive: cat.isActive,
      itemCount: countMap.get(String(cat._id)) || 0,
      createdAt: cat.createdAt,
      updatedAt: cat.updatedAt,
    })),
  });
});

export const createAdminCategory = asyncHandler(async (req, res) => {
  const { name, description, displayOrder, isActive } = req.body;
  const baseSlug = toSlug(name) || 'category';
  const existing = await Category.findOne({ slug: baseSlug }).lean();
  const slug = existing ? `${baseSlug}-${crypto.randomBytes(2).toString('hex')}` : baseSlug;

  const category = await Category.create({
    name,
    slug,
    description,
    displayOrder,
    isActive,
  });

  await logAuditEvent({
    action: 'category.created',
    actorEmail: req.owner.email,
    resourceType: 'Category',
    resourceId: category._id,
    status: 'success',
    details: `Created category "${category.name}"`,
    req,
  });

  res.status(201).json({
    success: true,
    data: { id: String(category._id), name: category.name },
  });
});

export const updateAdminCategory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid category ID.');
  }

  const category = await Category.findById(id);
  if (!category) {
    throw new ApiError(404, 'Category not found.');
  }

  const { name, description, displayOrder, isActive } = req.body;
  if (name !== undefined) category.name = name;
  if (description !== undefined) category.description = description;
  if (displayOrder !== undefined) category.displayOrder = displayOrder;
  if (isActive !== undefined) category.isActive = isActive;

  await category.save();

  await logAuditEvent({
    action: 'category.updated',
    actorEmail: req.owner.email,
    resourceType: 'Category',
    resourceId: category._id,
    status: 'success',
    details: `Updated category "${category.name}"`,
    req,
  });

  res.status(200).json({
    success: true,
    data: { id: String(category._id), name: category.name },
  });
});

export const deleteAdminCategory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid category ID.');
  }

  const linkedCount = await MenuItem.countDocuments({ category: id });
  if (linkedCount > 0) {
    throw new ApiError(
      400,
      `Cannot delete category with ${linkedCount} linked menu item(s). Reassign or delete those items first.`
    );
  }

  const deleted = await Category.findByIdAndDelete(id);
  if (!deleted) {
    throw new ApiError(404, 'Category not found.');
  }

  await logAuditEvent({
    action: 'category.deleted',
    actorEmail: req.owner.email,
    resourceType: 'Category',
    resourceId: deleted._id,
    status: 'success',
    details: `Deleted category "${deleted.name}"`,
    req,
  });

  res.status(200).json({
    success: true,
    message: 'Category deleted.',
  });
});
