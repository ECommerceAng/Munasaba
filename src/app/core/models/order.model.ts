export type OrderStatus =
  'pending' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled' | 'rejected';
export interface CartItem {
  id?: string;
  productId: string;
  quantity: number;
  eventId: string | null;
  offerType?: 'sale' | 'rent';
  startDate?: string;
  endDate?: string;
}

export function sameCartItem(first: CartItem, second: CartItem): boolean {
  return first.productId === second.productId
    && (first.eventId || null) === (second.eventId || null)
    && (first.offerType || 'sale') === (second.offerType || 'sale')
    && first.startDate === second.startDate && first.endDate === second.endDate;
}
export interface OrderItem extends CartItem {
  productName: string;
  unitPrice: number;
  total: number;
}
export interface SalesOrder {
  id: string;
  orderNumber: string;
  checkoutGroupId: string;
  userId: string;
  companyId: string;
  eventId: string | null;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  rfqId?: string | null;
  discount: number;
  totalPrice: number;
  createdAt: string;
  deliveryDate?: string | null;
  inventoryPolicy?: 'reserved-v1';
  deliveryAddress: { city: string; street: string; phone: string; contactName: string };
  payment: { method: 'mock' | 'cash'; status: 'pending' | 'paid' | 'refunded'; isMock: true };
  orderStatus: OrderStatus;
  statusHistory: { status: string; at: string; by?: string }[];
}

export function orderUnits(orders: SalesOrder[], productId: string, excludeId = ''): number {
  return orders
    .filter(
      (o) =>
        o.id !== excludeId &&
        o.inventoryPolicy === 'reserved-v1' &&
        ['pending', 'confirmed', 'shipped', 'delivered'].includes(o.orderStatus),
    )
    .reduce(
      (sum, o) =>
        sum +
        o.items
          .filter((i) => i.productId === productId)
          .reduce(
            (n, i) => n + (Number.isSafeInteger(i.quantity) && i.quantity > 0 ? i.quantity : 0),
            0,
          ),
      0,
    );
}

export function nextOrderStatuses(order: SalesOrder, seller: boolean): OrderStatus[] {
  if (!seller)
    return order.orderStatus === 'pending' || order.orderStatus === 'confirmed'
      ? ['cancelled']
      : [];
  switch (order.orderStatus) {
    case 'pending':
      return ['confirmed', 'rejected'];
    case 'confirmed':
      return ['shipped', 'cancelled'];
    case 'shipped':
      return ['delivered'];
    default:
      return [];
  }
}
