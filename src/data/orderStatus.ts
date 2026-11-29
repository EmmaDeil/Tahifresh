// Shared by the order server and the admin page, so both agree on the order lifecycle.
import type { FulfilmentMethod } from './delivery';

export type OrderStatus =
  | 'received'
  | 'packed'
  | 'in_transit'
  | 'ready_for_pickup'
  | 'delivered'
  | 'cancelled';

export const statusFlow: Record<FulfilmentMethod, OrderStatus[]> = {
  delivery: ['received', 'packed', 'in_transit', 'delivered'],
  pickup: ['received', 'packed', 'ready_for_pickup', 'delivered'],
};

export const statusLabels: Record<OrderStatus, string> = {
  received: 'Order received',
  packed: 'Packed',
  in_transit: 'On transit',
  ready_for_pickup: 'Ready for pick-up',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export function nextStatus(method: FulfilmentMethod, status: OrderStatus): OrderStatus | null {
  const flow = statusFlow[method];
  const i = flow.indexOf(status);
  return i >= 0 && i < flow.length - 1 ? flow[i + 1] : null;
}

export const isClosed = (status: OrderStatus) => status === 'delivered' || status === 'cancelled';
