import type { Order, OrderError, OrderStatus } from '../../domain/order/order.js';
import type { Result } from '../../domain/shared/result.js';
import type { ListQuery, Page, SaveError } from './out.js';

/*
 * Driving (inbound) ports: what the application offers. Any driving adapter
 * (HTTP, a queue consumer, a CLI, a test) talks to the core only through these.
 */

export type NotFound = { readonly type: 'order.not_found'; readonly id: string };
export type ApplicationError = OrderError | SaveError | NotFound;

export interface CreateOrderCommand {
  readonly customerId: string;
  readonly items: readonly { readonly sku: string; readonly quantity: number; readonly unitPriceCents: number }[];
}

export type CreateOrder = (command: CreateOrderCommand) => Promise<Result<Order, OrderError | SaveError>>;
export type GetOrder = (id: string) => Promise<Result<Order, NotFound>>;
export type ListOrders = (query: ListQuery) => Promise<Page<Order>>;
export type ConfirmOrder = (id: string) => Promise<Result<Order, ApplicationError>>;
export type CancelOrder = (id: string, reason?: string | null) => Promise<Result<Order, ApplicationError>>;

export interface OrderUseCases {
  readonly createOrder: CreateOrder;
  readonly getOrder: GetOrder;
  readonly listOrders: ListOrders;
  readonly confirmOrder: ConfirmOrder;
  readonly cancelOrder: CancelOrder;
}

export type { ListQuery, Page, OrderStatus };
