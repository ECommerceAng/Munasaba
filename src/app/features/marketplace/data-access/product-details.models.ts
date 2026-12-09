export interface RentalRecord {
  startDate: string;
  endDate: string;
  rentalStatus: string;
  items: { productId: string; quantity: number }[];
}

export interface AvailabilityBlock {
  resourceId: string;
  resourceType: string;
  startDate: string;
  endDate: string;
  blockedQuantity: number;
  status: string;
}

export interface PurchaseOrder {
  id?: string;
  orderNumber: string;
  checkoutGroupId: string;
  userId: string;
  companyId: string;
  eventId: null;
  rfqId: null;
  items: { productId: string; productName: string; quantity: number; unitPrice: number; total: number }[];
  subtotal: number;
  deliveryFee: number;
  discount: number;
  totalPrice: number;
  deliveryAddress: { city: string; street: string };
  payment: { method: string; status: string; isMock: boolean };
  orderStatus: string;
  statusHistory: { status: string; at: string }[];
  createdAt: string;
}

// Date ranges use an exclusive end date: a returned item can be rented again that day.
export function remainingRentalStock(stock: number, productId: string, start: string, end: string,
  rentals: RentalRecord[], blocks: AvailabilityBlock[]): number {
  const changes: { date: string; quantity: number }[] = [];
  const reserve = (from: string, to: string, quantity: number) => {
    if (!from || !to || from >= to || from >= end || to <= start || !Number.isFinite(quantity) || quantity <= 0) return;
    changes.push({ date: from < start ? start : from, quantity });
    changes.push({ date: to > end ? end : to, quantity: -quantity });
  };
  for (const rental of rentals) {
    if (!['pending', 'confirmed', 'approved', 'active', 'delivered', 'ongoing', 'overdue'].includes(rental.rentalStatus)) continue;
    if (!Array.isArray(rental.items)) continue;
    const quantity = rental.items.filter((item) => String(item.productId) === productId)
      .reduce((sum, item) => sum + Number(item.quantity || 0), 0);
    reserve(rental.startDate, rental.endDate, quantity);
  }
  for (const block of blocks) {
    if (block.status === 'active' && block.resourceType === 'product' && String(block.resourceId) === productId) {
      reserve(block.startDate, block.endDate, Number(block.blockedQuantity));
    }
  }
  const dates = [...new Set(changes.map((change) => change.date))].sort();
  let reserved = 0;
  let peak = 0;
  for (const date of dates) {
    reserved += changes.filter((change) => change.date === date).reduce((sum, change) => sum + change.quantity, 0);
    peak = Math.max(peak, reserved);
  }
  return Math.max(0, stock - peak);
}
