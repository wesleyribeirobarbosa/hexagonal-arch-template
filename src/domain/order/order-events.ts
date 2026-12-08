/** Facts that happened to an order. Published by the application after the state is saved. */
export type OrderEvent =
  | {
      readonly type: 'order.created';
      readonly orderId: string;
      readonly customerId: string;
      readonly totalCents: number;
      readonly occurredAt: Date;
    }
  | { readonly type: 'order.confirmed'; readonly orderId: string; readonly occurredAt: Date }
  | {
      readonly type: 'order.cancelled';
      readonly orderId: string;
      readonly reason: string | null;
      readonly occurredAt: Date;
    };
