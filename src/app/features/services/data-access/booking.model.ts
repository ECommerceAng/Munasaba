import { OfferingKind } from './offering.model';

export type BookingStatus = 'requested' | 'accepted' | 'rejected' | 'completed';

/** Booking request payload returned by POST /api/bookings. */
export interface CreateBookingInput {
  offeringId: string;
  eventDate: string;
  eventTime: string;
  eventType: string;
  guestCount: number;
  location: string;
  packageId?: string;
  customerName: string;
  customerEmail: string;
  phone: string;
  notes: string;
}

/** Booking resource returned by customer and seller booking endpoints. */
export interface Booking {
  id: string;
  offeringId: string;
  offeringKind: OfferingKind;
  offeringTitle: string;
  companyId: string;
  companyName: string;
  eventDate: string;
  eventTime: string;
  eventType: string;
  guestCount: number;
  location: string;
  packageId?: string;
  packageName?: string;
  customerName: string;
  customerEmail: string;
  phone: string;
  notes: string;
  estimatedTotal: number;
  currency: 'JOD';
  status: BookingStatus;
  createdAt: string;
}

export interface BookingStatusUpdate {
  status: BookingStatus;
  sellerNote?: string;
}
