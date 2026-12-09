import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { ApiBooking, ApiPricingType, ApiService, ApiServiceType, CreateApiBooking, CreateApiService } from './member-five-api.contract';
import { Booking, BookingStatus, BookingStatusUpdate, CreateBookingInput } from './booking.model';
import { CreateOfferingInput, Offering, OfferingKind } from './offering.model';
import { MemberFiveApiService } from './member-five-api.service';
import { TeamCategory, TeamCompany, TeamEvent, TeamUser } from './team-api.model';

@Injectable({ providedIn: 'root' })
export class MemberFiveDataService {
  private readonly api = inject(MemberFiveApiService);
  private readonly companyRequests = new Map<string, Promise<TeamCompany | undefined>>();

  async getOfferings(kind?: OfferingKind): Promise<Offering[]> {
    return (await this.getMarketplaceOfferings(kind)).offerings;
  }

  async getMarketplaceOfferings(kind?: OfferingKind): Promise<{ offerings: Offering[]; invalidRecords: number }> {
    // Ask MockAPI for only the active type needed by this section. Keep the local
    // checks below as a guard in case the remote filter is ignored or too broad.
    const records = await firstValueFrom(this.api.listServices({
      ...(kind ? { type: kind } : {}),
      status: 'active',
    }).pipe(timeout({ first: 10000 })));
    const validRecords = records.filter((record) => this.hasValidServiceShape(record));
    const offerings = await Promise.all(validRecords
      .filter((record) => record.status === 'active' && (!kind || this.toViewKind(record.type) === kind))
      .map((record) => this.toOfferingWithCompany(record)));
    return { offerings, invalidRecords: records.length - validRecords.length };
  }

  async getSignedInUser(firebaseUid: string): Promise<{ user: TeamUser; serviceCompany: TeamCompany | null }> {
    const users = await firstValueFrom(this.api.findUsersByFirebaseUid(firebaseUid).pipe(timeout({ first: 8000 })));
    const user = users.find((item) => item.firebaseUid === firebaseUid);
    if (!user) throw new Error('Your Firebase account is not linked to a users.id in Member 1’s API yet.');
    let companies: TeamCompany[] = [];
    try { companies = await firstValueFrom(this.api.listCompaniesByOwner(user.id).pipe(timeout({ first: 2500 }))); }
    catch { /* A customer account may not own a company; this must not block booking. */ }
    const serviceCompany = companies.find((company) =>
      company.status === 'approved' && (company.businessType === 'serviceProvider' || company.businessType === 'both'),
    ) ?? null;
    return { user, serviceCompany };
  }

  async getActiveCategories(kind?: OfferingKind): Promise<TeamCategory[]> {
    const categories = await firstValueFrom(this.api.listActiveCategories());
    return kind ? categories.filter((category) => category.type === kind) : categories;
  }

  async getUserEvents(userId: string): Promise<TeamEvent[]> {
    this.requireId(userId, 'users.id');
    return firstValueFrom(this.api.listEventsByUser(userId));
  }

  async getCompany(companyId: string): Promise<TeamCompany> {
    this.requireId(companyId, 'companies.id');
    return firstValueFrom(this.api.getCompany(companyId).pipe(timeout({ first: 5000 })));
  }

  async getCustomer(userId: string): Promise<TeamUser> {
    this.requireId(userId, 'users.id');
    return firstValueFrom(this.api.getUser(userId).pipe(timeout({ first: 5000 })));
  }

  private getCompanyRecord(companyId: string): Promise<TeamCompany | undefined> {
    let request = this.companyRequests.get(companyId);
    if (!request) {
      request = firstValueFrom(this.api.getCompany(companyId).pipe(timeout({ first: 1200 }))).catch(() => undefined);
      this.companyRequests.set(companyId, request);
    }
    return request;
  }

  async getManageableOfferings(companyId: string): Promise<Offering[]> {
    this.requireId(companyId, 'companyId');
    const records = await firstValueFrom(this.api.listServices().pipe(timeout({ first: 10000 })));
    return Promise.all(records
      .filter((record) => record.companyId === companyId && this.hasValidServiceShape(record))
      .map((record) => this.toOfferingWithCompany(record)));
  }

  async getOffering(id: string): Promise<Offering> {
    // Details and booking should request the selected record by its ID.
    let service: ApiService | undefined;
    try {
      const record = await firstValueFrom(this.api.getService(id).pipe(timeout({ first: 5000 })));
      if (record && String(record.id) === String(id)) service = record;
    } catch { /* Fall back to the collection if the single-record route fails. */ }

    if (!service) {
      const records = await firstValueFrom(this.api.listServices({ status: 'active' }).pipe(timeout({ first: 10000 })));
      service = records.find((record) => String(record.id) === String(id));
    }

    if (!service) throw new Error(`The Services API returned no record with ID ${id}.`);

    // The selected service is enough to render details and booking. Do not hold
    // the screen open while looking up the provider's optional display name.
    return this.toOffering(service, service.companyId);
  }

  async saveOffering(input: CreateOfferingInput): Promise<Offering> {
    const body = this.toApiService(input);
    const saved = input.id
      ? await firstValueFrom(this.api.updateService(input.id, body))
      : await firstValueFrom(this.api.createService(body));
    return this.toOfferingWithCompany(saved);
  }

  async removeOffering(id: string): Promise<void> {
    await firstValueFrom(this.api.deleteService(id));
  }

  async createBooking(input: CreateBookingInput, userId: string): Promise<Booking> {
    this.requireId(userId, 'users.id');
    const service = await firstValueFrom(this.api.getService(input.offeringId).pipe(timeout({ first: 5000 })));
    if (service.status !== 'active') throw new Error('This service is not accepting booking requests.');
    const selectedPackage = service.packages.find((item) => item.id === input.packageId);
    const price = selectedPackage?.price ?? service.price;
    const pricingType = selectedPackage?.pricingType ?? service.pricingType;
    const totalPrice = price * this.pricingQuantity(pricingType, input.guestsCount, input.startTime, input.endTime) + Math.max(0, input.additionalPrice ?? 0);
    const packageSnapshot = selectedPackage
      ? { id: selectedPackage.id, name: selectedPackage.name, price: selectedPackage.price, pricingType: selectedPackage.pricingType }
      : {};
    const now = new Date().toISOString();
    const body: CreateApiBooking = {
      bookingNumber: `BKG-${crypto.randomUUID()}`,
      userId,
      companyId: service.companyId,
      serviceId: service.id,
      eventId: input.eventId ?? null,
      bookingType: service.type,
      packageId: selectedPackage?.id ?? null,
      packageSnapshot,
      eventType: input.eventType,
      bookingDate: input.eventDate,
      startTime: input.startTime,
      endTime: input.endTime,
      guestsCount: input.guestsCount,
      location: input.location,
      specialRequirements: input.specialRequirements,
      totalPrice,
      payment: { status: 'unpaid', isMock: true },
      status: 'pending',
      statusHistory: [{ status: 'pending', changedAt: now, changedBy: userId }],
      createdAt: now,
    };
    const created = await firstValueFrom(this.api.createBooking(body));
    return this.toBooking(created, service);
  }

  async getMyBookings(userId: string): Promise<Booking[]> {
    this.requireId(userId, 'users.id');
    const bookings = await this.listBookingViews({ userId });
    return bookings.filter((booking) => booking.userId === userId);
  }

  async getSellerBookings(companyId: string): Promise<Booking[]> {
    this.requireId(companyId, 'companies.id');
    const bookings = await this.listBookingViews({ companyId });
    return bookings.filter((booking) => booking.companyId === companyId);
  }

  async updateBookingStatus(id: string, update: BookingStatusUpdate, changedBy: string): Promise<Booking | undefined> {
    this.requireId(changedBy, 'users.id');
    const current = await firstValueFrom(this.api.getBooking(id));
    if (!this.isAllowedTransition(current.status, update.status)) return undefined;
    const history = [
      ...current.statusHistory,
      { status: update.status, changedAt: new Date().toISOString(), changedBy, ...(update.note ? { note: update.note } : {}) },
    ];
    const saved = await firstValueFrom(this.api.updateBooking(id, { status: update.status, statusHistory: history }));
    const service = await firstValueFrom(this.api.getService(saved.serviceId));
    return this.toBooking(saved, service);
  }

  async getSuggestedPackage(guestCount: number): Promise<{ title: string; items: Offering[]; estimatedTotal: number }> {
    const items = (await this.getOfferings()).filter((offering) => !offering.minimumGuests || offering.minimumGuests <= guestCount).slice(0, 3);
    const estimatedTotal = items.reduce((total, offering) => total + (offering.priceUnit === 'person' ? offering.priceFrom * guestCount : offering.priceFrom), 0);
    return { title: guestCount > 120 ? 'Large Event Starter Package' : 'Balanced Event Starter Package', items, estimatedTotal };
  }

  private async listBookingViews(filters: { userId?: string; companyId?: string }): Promise<Booking[]> {
    const bookings = await firstValueFrom(this.api.listBookings(filters).pipe(timeout({ first: 10000 })));
    const serviceIds = [...new Set(bookings.map((booking) => booking.serviceId).filter(Boolean))];
    const relatedServices = await Promise.all(serviceIds.map(async (id) => {
      try {
        return await firstValueFrom(this.api.getService(id).pipe(timeout({ first: 5000 })));
      } catch {
        // Keep the booking visible even if its linked service was removed or is unavailable.
        return undefined;
      }
    }));
    const byId = new Map(relatedServices.filter((service): service is ApiService => Boolean(service)).map((service) => [service.id, service]));
    const companyIds = [...new Set(bookings.map((booking) => booking.companyId).filter(Boolean))];
    const companyNames = await Promise.all(companyIds.map(async (id) => [id, (await this.getCompanyRecord(id))?.name ?? id] as const));
    const companyNameById = new Map(companyNames);
    return bookings.map((booking) => this.toBooking(booking, byId.get(booking.serviceId), companyNameById.get(booking.companyId)));
  }

  private async toOfferingWithCompany(service: ApiService): Promise<Offering> {
    const company = await this.getCompanyRecord(service.companyId);
    return this.toOffering(service, company?.name ?? service.companyId, company);
  }

  private hasValidServiceShape(service: ApiService): boolean {
    const record = service as unknown as Record<string, unknown>;
    const location = record['location'];
    const validTypes: ApiServiceType[] = ['service', 'venue', 'catering', 'package'];
    const validStatuses = ['draft', 'active', 'suspended'];
    const validPricing = ['fixed', 'perPerson', 'perHour', 'perDay'];
    return typeof record['companyId'] === 'string' && Boolean(record['companyId'].trim())
      && typeof record['categoryId'] === 'string' && Boolean(record['categoryId'].trim())
      && typeof record['name'] === 'string' && Boolean(record['name'].trim())
      && typeof record['description'] === 'string' && Boolean(record['description'].trim())
      && validTypes.includes(record['type'] as ApiServiceType)
      && validStatuses.includes(String(record['status']))
      && validPricing.includes(String(record['pricingType']))
      && typeof record['price'] === 'number' && Number.isFinite(record['price'])
      && Array.isArray(record['images']) && Array.isArray(record['amenities']) && Array.isArray(record['packages'])
      && typeof location === 'object' && location !== null
      && typeof (location as Record<string, unknown>)['city'] === 'string';
  }

  private toOffering(service: ApiService, companyName: string, company?: TeamCompany): Offering {
    const details = service.serviceDetails;
    const savedPackageDetails = (details['packageDetails'] ?? {}) as Record<string, { description?: string; includes?: string[]; minimumGuests?: number }>;
    return {
      id: service.id,
      kind: this.toViewKind(service.type),
      title: service.name,
      subtitle: String(details['subtitle'] ?? service.description),
      description: service.description,
      category: String(details['categoryName'] ?? service.categoryId),
      categoryId: service.categoryId,
      companyId: service.companyId,
      companyName,
      providerType: company?.businessType,
      verifiedProvider: company?.status === 'approved',
      city: service.location.city,
      governorate: service.location.serviceArea?.[0] ?? service.location.city,
      area: service.location.area ?? '',
      priceFrom: service.price,
      priceUnit: this.fromApiPricing(service.pricingType),
      rating: Number(details['rating'] ?? 0),
      reviewCount: Number(details['reviewCount'] ?? 0),
      capacity: service.capacity ?? undefined,
      minimumGuests: service.minimumGuests ?? undefined,
      duration: String(details['duration'] ?? ''),
      amenities: service.amenities,
      menuItems: (service.menu ?? []).map((item) => ({
        name: String(item['name'] ?? 'Menu option'),
        description: String(item['description'] ?? ''),
        pricePerPerson: typeof item['pricePerPerson'] === 'number' ? item['pricePerPerson'] as number : undefined,
      })),
      supportedEventTypes: service.supportedEventTypes ?? [],
      images: service.images,
      packages: service.packages.map((item) => ({
        id: item.id,
        name: item.name,
        description: savedPackageDetails[item.id]?.description ?? item.name,
        price: item.price,
        priceUnit: this.fromApiPricing(item.pricingType),
        minimumGuests: savedPackageDetails[item.id]?.minimumGuests,
        includes: savedPackageDetails[item.id]?.includes ?? [],
      })),
      featured: Boolean(details['featured'] ?? false),
      active: service.status === 'active',
      apiRecord: service,
    };
  }

  private toApiService(input: CreateOfferingInput): CreateApiService {
    this.requireId(input.companyId, 'companies.id');
    this.requireId(input.categoryId, 'categories.id');
    const details: Record<string, unknown> = {
      subtitle: input.subtitle,
      categoryName: input.category,
      area: input.area,
      duration: input.duration,
      featured: input.featured,
      packageDetails: Object.fromEntries(input.packages.map((item) => [item.id, {
        description: item.description,
        includes: item.includes,
        minimumGuests: item.minimumGuests,
      }])),
    };
    const packages = input.packages.map((item) => ({
      id: item.id,
      name: item.name,
      price: item.price,
      pricingType: this.toApiPricing(item.priceUnit),
    }));
    const existing = input.apiRecord ? { ...input.apiRecord } : undefined;
    if (existing) delete (existing as Partial<ApiService>).id;
    return {
      ...(existing ?? {}),
      companyId: input.companyId,
      categoryId: input.categoryId,
      name: input.title,
      type: input.kind,
      description: input.description,
      images: input.images,
      price: input.priceFrom,
      pricingType: this.toApiPricing(input.priceUnit),
      location: { city: input.city, area: input.area, serviceArea: [input.governorate] },
      capacity: input.capacity ?? null,
      minimumGuests: input.minimumGuests ?? null,
      amenities: input.amenities,
      menu: existing?.menu ?? [],
      packages,
      supportedEventTypes: existing?.supportedEventTypes ?? [],
      serviceDetails: details,
      bookingTerms: existing?.bookingTerms ?? {},
      status: input.active ? 'active' : 'draft',
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      tags: existing?.tags ?? [],
      venueDimensions: existing?.venueDimensions ?? null,
      equipmentIncluded: existing?.equipmentIncluded ?? [],
      sustainabilityDetails: existing?.sustainabilityDetails ?? {},
    };
  }

  private toBooking(booking: ApiBooking, service?: ApiService, companyName = booking.companyId): Booking {
    const packageSnapshot = booking.packageSnapshot;
    return {
      id: booking.id,
      serviceId: booking.serviceId,
      bookingType: service ? this.toViewKind(service.type) : 'service',
      offeringTitle: service?.name ?? booking.serviceId,
      companyId: booking.companyId,
      companyName,
      bookingDate: booking.bookingDate,
      startTime: booking.startTime,
      endTime: booking.endTime,
      eventType: booking.eventType,
      guestsCount: booking.guestsCount,
      location: [booking.location.city, booking.location.area, booking.location.address].filter(Boolean).join(', '),
      packageId: booking.packageId ?? undefined,
      packageName: String(packageSnapshot['name'] ?? '') || undefined,
      userId: booking.userId,
      eventId: booking.eventId ?? null,
      specialRequirements: booking.specialRequirements,
      totalPrice: booking.totalPrice,
      currency: 'JOD',
      status: booking.status,
      createdAt: booking.createdAt,
      paymentStatus: booking.payment.status,
      offeringImage: service?.images[0],
      completedAt: [...booking.statusHistory].reverse().find((entry) => entry.status === 'completed')?.changedAt,
    };
  }

  private toViewKind(type: ApiServiceType): OfferingKind { return type === 'venue' || type === 'catering' ? type : 'service'; }
  private pricingQuantity(type: ApiPricingType, guests: number, start: string, end: string): number {
    if (type === 'perPerson') return guests;
    if (type !== 'perHour') return 1;
    const toMinutes = (time: string) => { const [hours, minutes] = time.split(':').map(Number); return hours * 60 + minutes; };
    return Math.max(1, (toMinutes(end) - toMinutes(start)) / 60);
  }
  private fromApiPricing(type: ApiPricingType): 'event' | 'person' | 'hour' | 'day' {
    return type === 'perPerson' ? 'person' : type === 'perHour' ? 'hour' : type === 'perDay' ? 'day' : 'event';
  }
  private toApiPricing(unit: 'event' | 'person' | 'hour' | 'day'): ApiPricingType {
    return unit === 'person' ? 'perPerson' : unit === 'hour' ? 'perHour' : unit === 'day' ? 'perDay' : 'fixed';
  }

  private requireId(value: string | null | undefined, label: string): asserts value is string {
    if (!value?.trim()) throw new Error(`The real ${label} from the shared team API is required; demo IDs are disabled.`);
  }

  private isAllowedTransition(current: BookingStatus, next: BookingStatus): boolean {
    const transitions: Record<BookingStatus, BookingStatus[]> = {
      pending: ['confirmed', 'rejected', 'cancelled'],
      confirmed: ['in-progress', 'completed', 'cancelled'],
      'in-progress': ['completed', 'cancelled'],
      rejected: [], completed: [], cancelled: [],
    };
    return transitions[current].includes(next);
  }
}
