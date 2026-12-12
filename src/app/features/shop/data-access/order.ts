import { StockUpdate } from './shop-models';

export interface OrderItem {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface OrderDeliveryAddress {
  contactName?: string;
  phone?: string;
  city: string;
  street: string;
}

export interface OrderPayment {
  method: string;
  status: string;
  isMock: boolean;
  transactionId?: string;
  stockUpdates?: StockUpdate[];
  amountUsd?: number;
}

export interface OrderStatusHistoryEntry {
  status: string;
  at: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  checkoutGroupId: string;
  userId: string;
  companyId: string;
  eventId: string | null;
  rfqId: string | null;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  discount: number;
  totalPrice: number;
  deliveryAddress: OrderDeliveryAddress;
  payment: OrderPayment;
  orderStatus: string;
  deliveryDate: string | null;
  statusHistory: OrderStatusHistoryEntry[];
  createdAt: string;
}
