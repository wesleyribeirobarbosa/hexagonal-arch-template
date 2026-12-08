import type { Clock, IdGenerator } from '../../src/application/ports/out.js';

/** A clock the test controls. */
export function fixedClock(start = new Date('2025-01-01T12:00:00.000Z')): Clock & { advance(ms: number): void } {
  let current = start.getTime();
  return {
    now: () => new Date(current),
    advance(ms) {
      current += ms;
    },
  };
}

/** Predictable ids: order-1, order-2, ... */
export function sequentialIds(prefix = 'order'): IdGenerator {
  let n = 0;
  return { next: () => `${prefix}-${++n}` };
}

export const keyboard = { sku: 'KB-0042', quantity: 2, unitPriceCents: 4990 };
export const mouse = { sku: 'MOUSE-7', quantity: 1, unitPriceCents: 12900 };
