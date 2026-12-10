export const RENTAL_TERMS_VERSION = 'v2';

export interface RentalItem {
  productId: string;
  productName: string;
  quantity: number;
  unitDailyPrice: number;
  total: number;
}

export interface Rental {
  id: string;
  rentalNumber: string;
  userId: string;
  companyId: string;
  eventId: string | null;
  items: RentalItem[];
  startDate: string;
  endDate: string;
  actualReturnDate: string | null;
  rentalDays: number;
  rentalCost: number;
  deliveryFee: number;
  securityDeposit: number;
  totalPrice: number;
  rentalStatus: string;
  payment: {
    status: string;
    isMock: boolean;
    paidAmount?: number;
    paidAt?: string;
    latePaidAt?: string;
    depositApplied?: number;
    depositRefunded?: number;
  };
  depositStatus: 'pending' | 'held' | 'refunded' | 'forfeited';
  contract: { accepted: boolean; termsVersion: string };
  deliveryAddress: { city: string; [key: string]: unknown };
  conditionBefore: Record<string, unknown>;
  conditionAfter: Record<string, unknown>;
  statusHistory: Record<string, unknown>[];
  createdAt: string;
}

export interface RentalFilters {
  userId?: string;
  companyId?: string;
  eventId?: string;
}

export interface RentalDraft {
  checkoutKey?: string;
  productId: string;
  userId: string;
  eventId?: string | null;
  startDate: string;
  endDate: string;
  quantity: number;
  deliveryAddress: Rental['deliveryAddress'];
  acceptedTermsVersion: string | null;
  expectedTotal?: number;
}

export type RentalStatusChange =
  | { status: 'approved' | 'rejected' | 'delivered' }
  | { status: 'returned'; actualReturnDate: string };

export type RentalPaymentPhase = 'initial' | 'late';

export interface AvailabilityBlock {
  id: string;
  companyId: string;
  resourceId: string;
  resourceType: 'product' | 'service' | 'venue' | 'catering' | 'package';
  startDate: string;
  endDate: string;
  startTime: string | null;
  endTime: string | null;
  blockedQuantity: number | null;
  reason: 'maintenance' | 'closed' | 'manual';
  status: 'active' | 'cancelled';
  createdAt: string;
}
