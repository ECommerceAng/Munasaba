import { OrderDeliveryAddress } from './order';

export interface CartItem {
  productId: string;
  offerType: string;
  quantity: number;
  eventId?: string | null;
  startDate?: string;
  endDate?: string;
}

export interface ShopUser {
  id: string;
  firebaseUid: string;
  fullName: string;
  role: string;
  status: string;
  cart: CartItem[];
  addresses: OrderDeliveryAddress[];
}

export interface ShopCompany {
  id: string;
  ownerId: string;
  name: string;
  status: string;
  businessType: string;
}

export interface ShopProduct {
  id: string;
  companyId: string;
  name: string;
  description: string;
  salePrice: number;
  totalQuantity: number;
  soldQuantity: number;
  deliveryFee: number;
  offerType: string;
  status: string;
  tags: string[];
}

export interface CartLine {
  item: CartItem;
  product: ShopProduct | null;
}

export interface StockUpdate {
  productId: string;
  quantity: number;
  beforeSoldQuantity: number;
  targetSoldQuantity: number;
  applied: boolean;
}

export interface RfqRequirement {
  name: string;
  quantity: number;
}

export interface OfferMessage {
  id: string;
  senderId: string;
  senderRole: string;
  text: string;
  createdAt: string;
}

export interface RfqOffer {
  id: string;
  companyId: string;
  totalPrice: number;
  terms: string;
  messages: OfferMessage[];
  status: string;
}

export interface Rfq {
  id: string;
  userId: string;
  eventId: string | null;
  title: string;
  description: string;
  eventType: string;
  requirements: RfqRequirement[];
  budget: number;
  eventDate: string;
  deadline: string;
  location: string;
  invitedCompanyIds: string[];
  offers: RfqOffer[];
  selectedOfferId: string | null;
  status: string;
  createdAt: string;
}
