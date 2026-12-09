import { Injectable } from '@angular/core';
import { Booking, BookingStatus, CreateBookingInput, BookingStatusUpdate } from './booking.model';
import { CreateOfferingInput, Offering, OfferingKind } from './offering.model';
import { MEMBER_FIVE_SEED } from './member-five-seed';

const OFFERINGS_KEY = 'munasaba.member5.offerings.v1';
const BOOKINGS_KEY = 'munasaba.member5.bookings.v1';
export const DEMO_SELLER_COMPANY_ID = 'company-citrus';

const bookingSeeds: Booking[] = [
  {
    id: 'BK-24081', offeringId: 'venue-citrus-garden', offeringKind: 'venue', offeringTitle: 'Citrus Garden Venue', eventTime: '18:00',
    companyId: 'company-citrus', companyName: 'Citrus Events', eventDate: '2026-12-22', eventType: 'Graduation', guestCount: 120,
    location: 'Amman, Airport Road', packageId: 'garden-evening', packageName: 'Evening Garden', customerName: 'Demo Customer',
    customerEmail: 'customer@example.test', phone: '0790000000', notes: 'Please arrange a welcome area before the event.', estimatedTotal: 950,
    currency: 'JOD', status: 'requested', createdAt: '2026-12-08T10:00:00.000Z',
  },
  {
    id: 'BK-24052', offeringId: 'catering-zaatar', offeringKind: 'catering', offeringTitle: 'Zaatar & Zayt Hospitality', eventTime: '09:00',
    companyId: 'company-zaatar', companyName: 'Zaatar & Zayt Hospitality', eventDate: '2026-12-18', eventType: 'Corporate meeting', guestCount: 55,
    location: 'Amman, Shmeisani', packageId: 'zaatar-coffee', packageName: 'Coffee & Welcome', customerName: 'Sample Client',
    customerEmail: 'client@example.test', phone: '0780000000', notes: 'Please include vegetarian options.', estimatedTotal: 770,
    currency: 'JOD', status: 'accepted', createdAt: '2026-12-06T09:30:00.000Z',
  },
];

@Injectable({ providedIn: 'root' })
export class MemberFiveDataService {
  getOfferings(kind?: OfferingKind): Offering[] {
    return this.read<Offering[]>(OFFERINGS_KEY, MEMBER_FIVE_SEED)
      .filter((offering) => offering.active && (!kind || offering.kind === kind));
  }

  getManageableOfferings(): Offering[] {
    return this.read<Offering[]>(OFFERINGS_KEY, MEMBER_FIVE_SEED).filter((offering) => offering.companyId === DEMO_SELLER_COMPANY_ID);
  }

  getOffering(id: string): Offering | undefined {
    return this.read<Offering[]>(OFFERINGS_KEY, MEMBER_FIVE_SEED).find((offering) => offering.id === id);
  }

  saveOffering(input: CreateOfferingInput): Offering {
    const offerings = this.read<Offering[]>(OFFERINGS_KEY, MEMBER_FIVE_SEED);
    const id = input.id ?? `offer-${Date.now()}`;
    const saved: Offering = { ...input, id, rating: input.id ? (offerings.find((item) => item.id === id)?.rating ?? 0) : 0, reviewCount: input.id ? (offerings.find((item) => item.id === id)?.reviewCount ?? 0) : 0 };
    const index = offerings.findIndex((offering) => offering.id === id);
    if (index >= 0) offerings[index] = saved;
    else offerings.unshift(saved);
    this.write(OFFERINGS_KEY, offerings);
    return saved;
  }

  removeOffering(id: string): void {
    const offerings = this.read<Offering[]>(OFFERINGS_KEY, MEMBER_FIVE_SEED).filter((offering) => offering.id !== id);
    this.write(OFFERINGS_KEY, offerings);
  }

  createBooking(input: CreateBookingInput): Booking {
    const offering = this.getOffering(input.offeringId);
    if (!offering) throw new Error('This offer is no longer available. Refresh and try again.');
    const selectedPackage = offering.packages.find((item) => item.id === input.packageId) ?? offering.packages[0];
    if (offering.minimumGuests && input.guestCount < offering.minimumGuests) {
      throw new Error(`This offer requires at least ${offering.minimumGuests} guests.`);
    }
    const bookings = this.read<Booking[]>(BOOKINGS_KEY, bookingSeeds);
    const booking: Booking = {
      id: `BK-${Math.floor(10000 + Math.random() * 89999)}`, offeringId: offering.id, offeringKind: offering.kind,
      offeringTitle: offering.title, companyId: offering.companyId, companyName: offering.companyName,
      eventDate: input.eventDate, eventTime: input.eventTime, eventType: input.eventType, guestCount: input.guestCount, location: input.location,
      packageId: selectedPackage?.id, packageName: selectedPackage?.name, customerName: input.customerName,
      customerEmail: input.customerEmail, phone: input.phone, notes: input.notes,
      estimatedTotal: selectedPackage ? selectedPackage.price * (selectedPackage.priceUnit === 'person' ? input.guestCount : 1) : offering.priceFrom * (offering.priceUnit === 'person' ? input.guestCount : 1),
      currency: 'JOD', status: 'requested', createdAt: new Date().toISOString(),
    };
    bookings.unshift(booking);
    this.write(BOOKINGS_KEY, bookings);
    return booking;
  }

  getMyBookings(): Booking[] {
    return this.read<Booking[]>(BOOKINGS_KEY, bookingSeeds);
  }

  getSellerBookings(): Booking[] {
    return this.read<Booking[]>(BOOKINGS_KEY, bookingSeeds).filter((booking) => booking.companyId === DEMO_SELLER_COMPANY_ID);
  }

  updateBookingStatus(id: string, update: BookingStatusUpdate): Booking | undefined {
    const bookings = this.read<Booking[]>(BOOKINGS_KEY, bookingSeeds);
    const booking = bookings.find((item) => item.id === id);
    if (!booking || !this.isAllowedTransition(booking.status, update.status)) return undefined;
    booking.status = update.status;
    this.write(BOOKINGS_KEY, bookings);
    return booking;
  }

  getSuggestedPackage(guestCount: number): { title: string; items: Offering[]; estimatedTotal: number } {
    const items = this.getOfferings().filter((offering) => !offering.minimumGuests || offering.minimumGuests <= guestCount).slice(0, 3);
    const estimatedTotal = items.reduce((total, offering) => total + (offering.priceUnit === 'person' ? offering.priceFrom * guestCount : offering.priceFrom), 0);
    return { title: guestCount > 120 ? 'Large Event Starter Package' : 'Balanced Event Starter Package', items, estimatedTotal };
  }

  private isAllowedTransition(current: BookingStatus, next: BookingStatus): boolean {
    const transitions: Record<BookingStatus, BookingStatus[]> = {
      requested: ['accepted', 'rejected'], accepted: ['completed', 'rejected'], rejected: [], completed: [],
    };
    return transitions[current].includes(next);
  }

  private read<T>(key: string, fallback: T): T {
    if (typeof localStorage === 'undefined') return fallback;
    try {
      const value = localStorage.getItem(key);
      return value ? (JSON.parse(value) as T) : fallback;
    } catch {
      return fallback;
    }
  }

  private write(key: string, value: unknown): void {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(value));
  }
}
