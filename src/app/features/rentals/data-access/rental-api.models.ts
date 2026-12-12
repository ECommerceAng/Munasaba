export const RENTAL_TERMS_VERSION = 'v2';

export const RENTAL_TERMS = [
  'The request waits for equipment company approval. Demo payment is available after approval and before delivery.',
  'Return the equipment by the date shown in the rental summary. Each late day is charged at the daily rate saved with the request.',
  'Early return does not reduce the agreed rental fee. The deposit is settled separately.',
  'The deposit is included in the total due. On return, late fees are deducted from it and the remainder is refunded in the demo. Any fee beyond the deposit remains due.',
] as const;

export type RentalEquipmentCondition = 'good' | 'wear' | 'damage';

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
  contract: RentalContract;
  deliveryAddress: { city: string; [key: string]: unknown };
  conditionBefore: RentalConditionReport;
  conditionAfter: RentalConditionReport;
  statusHistory: Record<string, unknown>[];
  createdAt: string;
}

function rentalCreationTime(rental: Rental): number {
  const createdAt = Date.parse(rental.createdAt);
  return Number.isFinite(createdAt) ? createdAt : Date.parse(rental.contract?.createdAt ?? '') || 0;
}

export function newestRentalsFirst(rentals: readonly Rental[]): Rental[] {
  return [...rentals].sort((first, second) => rentalCreationTime(second) - rentalCreationTime(first));
}

export interface RentalContractSignature {
  signerId: string;
  signerName: string;
  signedAt: string;
  signatureImage: string;
  confirmed: boolean;
}

export interface RentalContractSnapshot {
  rentalNumber: string;
  customer: { id: string; name: string; email?: string; phone?: string };
  company: { id: string; name: string; email?: string; phone?: string };
  items: RentalItem[];
  startDate: string;
  endDate: string;
  rentalDays: number;
  rentalCost: number;
  deliveryFee: number;
  securityDeposit: number;
  totalPrice: number;
  deliveryAddress: { city: string; address: string };
  terms: string[];
}

export interface RentalContract {
  accepted: boolean;
  termsVersion: string;
  status?: 'awaiting-company-signature' | 'signed' | 'rejected';
  createdAt?: string;
  completedAt?: string | null;
  snapshot?: RentalContractSnapshot;
  customerSignature?: RentalContractSignature | null;
  companySignature?: RentalContractSignature | null;
}

export interface RentalConditionReport {
  condition?: RentalEquipmentCondition;
  notes?: string;
  recordedAt?: string;
  recordedBy?: string;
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
  customerName?: string;
  customerSignatureImage?: string;
  expectedTotal?: number;
}

export type RentalStatusChange =
  | { status: 'approved'; companySignatureImage?: string }
  | { status: 'rejected' }
  | { status: 'delivered'; condition: RentalEquipmentCondition; notes?: string }
  | { status: 'returned'; actualReturnDate: string; condition: RentalEquipmentCondition; notes?: string };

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
