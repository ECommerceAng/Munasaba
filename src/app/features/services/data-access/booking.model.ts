import { OfferingKind } from './offering.model';

import { ApiBookingStatus } from './member-five-api.contract';

export type BookingStatus = ApiBookingStatus;

/** Fields collected from the customer; identity comes from the shared account/profile API. */
export interface CreateBookingInput {
  offeringId: string;
  expectedTotal?: number;
  eventDate: string;
  startTime: string;
  endTime: string;
  eventType: string;
  guestsCount: number;
  location: { city: string; area?: string; address?: string };
  packageId?: string;
  additionalPrice?: number;
  eventId?: string | null;
  specialRequirements: string;
}

/** Booking resource returned by customer and seller booking endpoints. */
export interface Booking {
  id: string;
  serviceId: string;
  bookingType: OfferingKind | 'package';
  offeringTitle: string;
  companyId: string;
  companyName: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  eventType: string;
  guestsCount: number;
  location: string;
  packageId?: string;
  packageName?: string;
  packageComponents?: string[];
  userId: string;
  customerName?: string;
  eventId?: string | null;
  specialRequirements: string;
  totalPrice: number;
  currency: 'JOD';
  status: BookingStatus;
  createdAt: string;
  paymentStatus?: 'unpaid' | 'paid' | 'refunded';
  offeringImage?: string;
  completedAt?: string;
  payment?: {status: 'unpaid' | 'paid' | 'refunded'; isMock: true};
}

export interface BookingStatusUpdate {
  status: BookingStatus;
  note?: string;
}
