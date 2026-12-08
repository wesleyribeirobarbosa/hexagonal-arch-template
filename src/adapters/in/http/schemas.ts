import { z } from 'zod';
import type { Order } from '../../../domain/order/order.js';

/* HTTP contract. Validation and OpenAPI docs both come from these schemas. */

export const OrderItemBody = z.object({
  sku: z.string().min(1).max(40).meta({ example: 'KB-0042' }),
  quantity: z.number().int().positive().meta({ example: 2 }),
  unitPriceCents: z.number().int().nonnegative().meta({ example: 4990 }),
});

export const CreateOrderBody = z.object({
  customerId: z.string().min(1).max(64).meta({ example: 'customer-123' }),
  items: z.array(OrderItemBody).min(1).max(100),
});

// The body is optional: no body arrives as null.
export const CancelOrderBody = z.object({ reason: z.string().max(500).optional() }).nullish();

export const OrderParams = z.object({ id: z.string().min(1).max(64) });

export const ListOrdersQuery = z.object({
  status: z.enum(['pending', 'confirmed', 'cancelled']).optional(),
  customerId: z.string().min(1).max(64).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export const OrderResponse = z.object({
  id: z.string(),
  customerId: z.string(),
  items: z.array(z.object({ sku: z.string(), quantity: z.number(), unitPriceCents: z.number() })),
  status: z.enum(['pending', 'confirmed', 'cancelled']),
  totalCents: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
  version: z.number(),
});

export const OrderPageResponse = z.object({
  items: z.array(OrderResponse),
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
});

export const Problem = z
  .object({ type: z.string(), title: z.string(), status: z.number(), detail: z.string().optional() })
  .loose();

export function toResponse(order: Order): z.infer<typeof OrderResponse> {
  return {
    ...order,
    items: [...order.items],
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
  };
}
