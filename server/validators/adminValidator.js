import { z } from 'zod';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

export const adminLoginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required').max(128),
  rememberMe: z.boolean().optional().default(false),
  totpCode: z.string().trim().max(10).optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(16, 'Invalid reset token'),
  newPassword: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password too long'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters')
    .max(128, 'Password too long'),
});

export const totpVerifySchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit authenticator code'),
});

export const updateOrderStatusSchema = z.object({
  orderStatus: z.enum(['new', 'accepted', 'preparing', 'ready', 'served', 'cancelled']),
});

export const menuItemPayloadSchema = z.object({
  name: z.string().trim().min(2, 'Item name is required').max(100),
  description: z.string().trim().min(4, 'Description is required').max(500),
  priceInr: z.number().min(0, 'Price must be 0 or greater').max(100000),
  categoryId: z.string().regex(objectIdRegex, 'Valid category is required'),
  imageUrl: z.string().trim().max(500).optional().default(''),
  dietaryType: z.enum(['veg', 'non-veg']),
  isAvailable: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
  displayOrder: z.number().int().min(0).max(9999).optional().default(0),
});

export const categoryPayloadSchema = z.object({
  name: z.string().trim().min(2, 'Category name is required').max(60),
  description: z.string().trim().max(300).optional().default(''),
  displayOrder: z.number().int().min(0).max(9999).optional().default(0),
  isActive: z.boolean().optional().default(true),
});

export const tablePayloadSchema = z.object({
  tableNumber: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, 'Table number is required (e.g. T06)')
    .max(12),
  capacity: z.number().int().min(1).max(30).optional().default(4),
  isActive: z.boolean().optional().default(true),
});

export const updateSettingsSchema = z.object({
  name: z.string().trim().min(1, 'Restaurant name is required').max(80).optional(),
  tagline: z.string().trim().max(160).optional(),
  logoUrl: z.string().trim().max(500).optional(),
  phone: z.string().trim().max(30).optional(),
  address: z.string().trim().max(300).optional(),
  openingHours: z.string().trim().max(120).optional(),
  currency: z.string().trim().toUpperCase().min(3).max(5).optional(),
  currencySymbol: z.string().trim().min(1).max(5).optional(),
  timezone: z.string().trim().min(2).max(60).optional(),
  isMenuVisible: z.boolean().optional(),
  isAcceptingOrders: z.boolean().optional(),
});
