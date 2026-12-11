import { z } from 'zod';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const orderItemInputSchema = z.object({
  menuItemId: z.string().regex(objectIdRegex, 'Invalid menu item ID'),
  quantity: z
    .number({ invalid_type_error: 'Quantity must be a number' })
    .int('Quantity must be a whole number')
    .min(1, 'Quantity must be at least 1')
    .max(20, 'Maximum 20 units per item'),
  specialInstructions: z.string().trim().max(250, 'Item instructions too long').optional().default(''),
});

export const createOrderSchema = z.object({
  tableToken: z.string().trim().min(16, 'Invalid table token').max(128, 'Invalid table token'),
  items: z
    .array(orderItemInputSchema)
    .min(1, 'Order must contain at least one item')
    .max(50, 'Too many items in a single order'),
  customerName: z.string().trim().max(80, 'Customer name must be 80 characters or fewer').optional().default(''),
  specialInstructions: z
    .string()
    .trim()
    .max(500, 'Special instructions must be 500 characters or fewer')
    .optional()
    .default(''),
  clientRequestId: z.string().trim().min(8).max(64).optional(),
  sessionToken: z.string().trim().min(16).max(128).optional(),
});
