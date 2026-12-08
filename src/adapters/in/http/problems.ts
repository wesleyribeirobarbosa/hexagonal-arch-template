import type { FastifyReply } from 'fastify';
import type { ApplicationError } from '../../../application/ports/in.js';

/**
 * Translates application errors into HTTP, as RFC 9457 problem details.
 * This mapping is the only place where the core's error codes meet status codes.
 */
const STATUS: Record<ApplicationError['type'], number> = {
  'order.invalid_customer': 422,
  'order.empty': 422,
  'order.too_many_items': 422,
  'order.invalid_item': 422,
  'order.invalid_transition': 409,
  'order.conflict': 409,
  'order.not_found': 404,
};

const TITLE: Record<ApplicationError['type'], string> = {
  'order.invalid_customer': 'Invalid customer',
  'order.empty': 'An order needs at least one item',
  'order.too_many_items': 'Too many items',
  'order.invalid_item': 'Invalid item',
  'order.invalid_transition': 'Status change not allowed',
  'order.conflict': 'The order was changed by someone else, retry',
  'order.not_found': 'Order not found',
};

export function sendProblem(reply: FastifyReply, error: ApplicationError) {
  const { type, ...details } = error;
  const status = STATUS[type];
  return reply
    .code(status)
    .type('application/problem+json')
    .send({ type, title: TITLE[type], status, ...details });
}
