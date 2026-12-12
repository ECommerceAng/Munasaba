import { SalesOrder } from '@core/models/order.model';
import { Rental } from '../../rentals/data-access/rental-api.models';

export type DeliveryStepIcon = 'request' | 'approved' | 'truck' | 'returned' | 'home';

export interface DeliveryTracking {
  id: string; kind: 'sale' | 'rental'; number: string; status: string; createdAt: string;
  address: { city?: string; street?: string; phone?: string; contactName?: string };
  items: { name: string; quantity: number }[];
  history: { status: string; at: string }[];
  steps: { status: string; label: string; icon: DeliveryStepIcon }[];
  date?: string | null;
}
export function saleDelivery(order: SalesOrder): DeliveryTracking {
  return { id: order.id, kind: 'sale', number: order.orderNumber, status: order.orderStatus, createdAt: order.createdAt,
    address: order.deliveryAddress || {}, items: (order.items || []).map(i => ({ name: i.productName, quantity: i.quantity })),
    history: (order.statusHistory || []).map(h => ({ status: h.status, at: h.at })), date: order.deliveryDate,
    steps: [{ status: 'pending', label: 'Order received', icon: 'request' }, { status: 'confirmed', label: 'Order confirmed', icon: 'approved' },
      { status: 'shipped', label: 'On the way', icon: 'truck' }, { status: 'delivered', label: 'Delivered', icon: 'home' }],
  };
}
export function rentalDelivery(rental: Rental): DeliveryTracking {
  return { id: rental.id, kind: 'rental', number: rental.rentalNumber, status: rental.rentalStatus, createdAt: rental.createdAt,
    address: rental.deliveryAddress || {}, items: (rental.items || []).map(i => ({ name: i.productName, quantity: i.quantity })),
    history: (rental.statusHistory || []).map(h => ({ status: String(h['status'] || ''), at: String(h['changedAt'] || h['at'] || '') })),
    date: rental.startDate,
    steps: [{ status: 'pending', label: 'Rental requested', icon: 'request' }, { status: 'approved', label: 'Approved — awaiting delivery', icon: 'approved' },
      { status: 'delivered', label: 'Delivered', icon: 'truck' }, { status: 'returned', label: 'Equipment returned', icon: 'returned' }],
  };
}
