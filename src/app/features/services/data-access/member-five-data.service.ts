import { AuthService } from '@core/auth/auth.service';
import { readableName } from '@core/models/display-name';
import { bookingConflict, serviceBlocked } from './booking-availability';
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
  private readonly auth = inject(AuthService);
  private readonly customerRequests = new Map<string, Promise<TeamUser>>();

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
    const validRecords = records.filter((record) => this.hasValidServiceShape(record) && record.type!=='package');
    const companyIds = [...new Set(validRecords.map(s => s.companyId))];
    const companyResults = await Promise.allSettled(companyIds.map(id => this.getCompany(id)));
    const companies = companyResults.filter((r):r is PromiseFulfilledResult<TeamCompany>=>r.status==='fulfilled').map(r=>r.value);
    const approvedIds = new Set(companies.filter(c => c.status === 'approved').map(c => c.id));
    const offerings = await Promise.all(validRecords
      .filter((record) => record.status === 'active' && approvedIds.has(record.companyId) && (!kind || this.toViewKind(record.type) === kind))
      .map((record) => this.toOfferingWithCompany(record)));
    return { offerings, invalidRecords: records.length - validRecords.length };
  }

  async getSignedInUser(firebaseUid: string): Promise<{ user: TeamUser; serviceCompany: TeamCompany | null }> {
    const profile = this.auth.requireAccount(['customer','serviceProvider']);
    if (profile.firebaseUid !== firebaseUid) throw new Error('This account does not belong to your session.');
    const users = await firstValueFrom(this.api.findUsersByFirebaseUid(firebaseUid).pipe(timeout({ first: 8000 })));
    const user = users.find((item) => item.firebaseUid === firebaseUid);
    if (!user || user.id !== profile.id) throw new Error('Your account profile could not be verified.');
    let companies: TeamCompany[] = [];
    try { companies = await firstValueFrom(this.api.listCompaniesByOwner(user.id).pipe(timeout({ first: 2500 }))); }
    catch { /* A customer account may not own a company; this must not block booking. */ }
    const serviceCompany = companies.find((company) =>
      profile.role === 'serviceProvider' && company.ownerId === user.id && company.status === 'approved' && (company.businessType === 'serviceProvider' || company.businessType === 'both'),
    ) ?? null;
    return { user, serviceCompany };
  }

  async getActiveCategories(kind?: OfferingKind): Promise<TeamCategory[]> {
    const categories = await firstValueFrom(this.api.listActiveCategories());
    return kind ? categories.filter((category) => category.type === kind) : categories;
  }

  async getUserEvents(userId: string): Promise<TeamEvent[]> {
    if (this.auth.requireAccount(['customer']).id !== userId) throw new Error('These events do not belong to your account.');
    return firstValueFrom(this.api.listEventsByUser(userId));
  }

  async getCompany(companyId: string): Promise<TeamCompany> {
    this.requireId(companyId, 'companies.id');
    return firstValueFrom(this.api.getCompany(companyId).pipe(timeout({ first: 5000 })));
  }

  async getCustomer(userId: string): Promise<TeamUser> {
    this.requireId(userId, 'users.id');
    const key = `${this.auth.profile()?.id || ''}:${userId}`;
    let request = this.customerRequests.get(key);
    if (!request) {
      request = firstValueFrom(this.api.getUser(userId).pipe(timeout({ first: 5000 }))).catch(error => {
        this.customerRequests.delete(key); throw error;
      });
      this.customerRequests.set(key, request);
    }
    return request;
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
    await this.ownedServiceCompany(companyId);
    const records = await firstValueFrom(this.api.listServices({companyId}).pipe(timeout({ first: 10000 })));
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

    if (!service || service.status !== 'active' || !this.hasValidServiceShape(service)) throw new Error('This offering is unavailable.');
    if ((await this.getCompany(service.companyId)).status !== 'approved') throw new Error('This provider is unavailable.');

    // The selected service is enough to render details and booking. Do not hold
    // the screen open while looking up the provider's optional display name.
    return this.toOfferingWithCompany(service);
  }

  async saveOffering(input: CreateOfferingInput): Promise<Offering> {
    const user = this.auth.requireAccount(['serviceProvider']);
    const context = await this.getSignedInUser(user.firebaseUid);
    if (!context.serviceCompany || context.serviceCompany.id !== input.companyId) throw new Error('This company does not belong to your account.');
    if (input.id) {
      const previous = await firstValueFrom(this.api.getService(input.id));
      if (previous.companyId !== context.serviceCompany.id || previous.status === 'suspended') throw new Error('This service cannot be edited by your account.');
    }
    const body = this.toApiService(input);
    const saved = input.id
      ? await firstValueFrom(this.api.updateService(input.id, body))
      : await firstValueFrom(this.api.createService(body));
    return this.toOfferingWithCompany(saved);
  }

  async removeOffering(id: string): Promise<void> {
    const current = await firstValueFrom(this.api.getService(id));
    const user = this.auth.requireAccount(['serviceProvider']);
    if (current.status === 'suspended' || (await this.getCompany(current.companyId)).ownerId !== user.id) throw new Error('This service does not belong to your company.');
    await firstValueFrom(this.api.updateService(id, { status: 'draft' }));
  }

  async createBooking(input: CreateBookingInput, userId: string): Promise<Booking> {
    this.requireId(userId, 'users.id');
    if (this.auth.requireAccount(['customer']).id !== userId) throw new Error('Sign in with your own verified account.');
    if (input.eventDate < new Date().toLocaleDateString('en-CA') || !/^\d{4}-\d{2}-\d{2}$/.test(input.eventDate) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.endTime) || input.startTime >= input.endTime ||
      !Number.isSafeInteger(input.guestsCount) || input.guestsCount < 1) throw new Error('Choose valid dates, times, and a whole guest count.');
    if (input.eventId && !(await this.getUserEvents(userId)).some(e => e.id === input.eventId)) throw new Error('Select an event belonging to your account.');
    const service = await firstValueFrom(this.api.getService(input.offeringId).pipe(timeout({ first: 5000 })));
    if (service.status !== 'active') throw new Error('This service is not accepting booking requests.');
    if ((await this.getCompany(service.companyId)).status !== 'approved') throw new Error('This provider is unavailable.');
    const customerBookings = await firstValueFrom(this.api.listBookings({ userId }).pipe(timeout({ first: 10000 })));
    if (customerBookings.some(booking => booking.userId === userId && booking.serviceId === service.id &&
      ['pending', 'confirmed', 'in-progress'].includes(booking.status))) {
      throw new Error('You already have an active request for this listing. Track it in My Bookings before requesting it again.');
    }
    if ((service.type === 'venue' && service.capacity && input.guestsCount > service.capacity) ||
      (service.type === 'catering' && service.minimumGuests && input.guestsCount < service.minimumGuests))
      throw new Error('The guest count is outside this offering’s limits.');
    const blocks = await firstValueFrom(this.api.listAvailability());
    const requestedSlot = {serviceId: service.id, bookingDate: input.eventDate, startTime: input.startTime, endTime: input.endTime};
    if (serviceBlocked(blocks,requestedSlot) || bookingConflict(await firstValueFrom(this.api.listBookings()), requestedSlot)) throw new Error('This date is already reserved. Select another date.');
    const selectedPackage = service.packages.find((item) => item.id === input.packageId);
    if (input.packageId && !selectedPackage) throw new Error('The selected package changed. Review this offering again.');
    const price = selectedPackage?.price ?? service.price;
    const pricingType = selectedPackage?.pricingType ?? service.pricingType;
    const totalPrice = Math.round((price * this.pricingQuantity(pricingType, input.guestsCount, input.startTime, input.endTime) + Math.max(0, input.additionalPrice ?? 0)) * 1000) / 1000;
    if (!Number.isFinite(totalPrice) || totalPrice <= 0) throw new Error('This offering has an invalid price.');
    if (input.expectedTotal !== undefined && Math.abs(totalPrice - input.expectedTotal) > .001) throw new Error('The price changed. Review the updated offering before booking.');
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
    if (this.auth.requireAccount(['customer']).id !== userId) throw new Error('These bookings do not belong to your account.');
    const bookings = await this.listBookingViews({ userId });
    return bookings.filter((booking) => booking.userId === userId);
  }

  async getUnavailableBookingDates(serviceId: string): Promise<string[]> {
    this.requireId(serviceId, 'services.id');
    const [bookings, blocks] = await Promise.all([
      firstValueFrom(this.api.listBookings().pipe(timeout({ first: 10000 }))),
      firstValueFrom(this.api.listAvailability().pipe(timeout({ first: 10000 }))),
    ]);
    const dates = new Set(bookings
      .filter((booking) => booking.serviceId === serviceId && ['pending', 'confirmed', 'in-progress', 'completed'].includes(booking.status))
      .map((booking) => booking.bookingDate));
    for (const block of blocks) {
      if (block.status !== 'active' || block.resourceType === 'product' || block.resourceId !== serviceId) continue;
      const start = new Date(`${block.startDate}T12:00:00`);
      const end = new Date(`${block.endDate}T12:00:00`);
      if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) continue;
      for (const date = new Date(start); date <= end; date.setDate(date.getDate() + 1)) {
        dates.add(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`);
      }
    }
    return [...dates].filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort();
  }

  async getActiveBookingServiceIds(userId: string): Promise<string[]> {
    this.requireId(userId, 'users.id');
    if (this.auth.requireAccount(['customer']).id !== userId) throw new Error('These bookings do not belong to your account.');
    const bookings = await firstValueFrom(this.api.listBookings({ userId }).pipe(timeout({ first: 10000 })));
    return [...new Set(bookings
      .filter(booking => booking.userId === userId && ['pending', 'confirmed', 'in-progress'].includes(booking.status))
      .map(booking => booking.serviceId))];
  }

  async getSellerBookings(companyId: string): Promise<Booking[]> {
    const actorId = this.auth.requireAccount(['serviceProvider']).id;
    await this.ownedServiceCompany(companyId);
    const bookings = await this.listBookingViews({ companyId });
    const owned = bookings.filter((booking) => booking.companyId === companyId);
    const named = await Promise.all(owned.map(async booking => {
      const customer = await this.getCustomer(booking.userId).catch(() => undefined);
      return { ...booking, customerName: readableName(customer?.fullName) || 'Customer' };
    }));
    if (this.auth.requireAccount(['serviceProvider']).id !== actorId) throw new Error('The signed-in account changed.');
    return named;
  }

  async updateBookingStatus(id: string, update: BookingStatusUpdate, changedBy: string): Promise<Booking | undefined> {
    const actor = this.auth.requireAccount(update.status === 'cancelled' ? ['customer','serviceProvider'] : ['serviceProvider']);
    if (actor.id !== changedBy) throw new Error('This account does not belong to your session.');
    const current = await firstValueFrom(this.api.getBooking(id));
    if (this.auth.profile()?.id !== changedBy || !this.auth.emailVerified()) throw new Error('Sign in with your own verified account.');
    const customer = actor.role === 'customer' && current.userId === changedBy;
    const company = await this.getCompany(current.companyId);
    const supplier = actor.role === 'serviceProvider' && company.ownerId === changedBy && company.status === 'approved';
    if (update.status === 'cancelled' ? !customer && !supplier : !supplier) throw new Error('You cannot update this booking.');
    if (!this.isAllowedTransition(current.status, update.status)) return undefined;
    const now = new Date();
    if (update.status === 'cancelled' && new Date(`${current.bookingDate}T${current.startTime}`).getTime() <= now.getTime()) throw new Error('An event that has started cannot be cancelled.');
    if (update.status === 'confirmed' && (serviceBlocked(await firstValueFrom(this.api.listAvailability()), current) || bookingConflict(await firstValueFrom(this.api.listBookings()), current, current.id))) throw new Error('This time is already reserved.');
    if (update.status === 'in-progress' && current.payment.status !== 'paid') throw new Error('The customer must complete demo payment before this booking can move in progress.');
    if (update.status === 'completed' && current.payment.status !== 'paid') throw new Error('Complete mock payment before recording completion.');
    if (update.status === 'completed' && new Date(`${current.bookingDate}T${current.endTime}`).getTime() > now.getTime()) throw new Error('The booking cannot be completed before its end time.');
    const history = [
      ...current.statusHistory,
      { status: update.status, changedAt: new Date().toISOString(), changedBy, ...(update.note ? { note: update.note } : {}) },
    ];
    const saved = await firstValueFrom(this.api.updateBooking(id, { status: update.status, statusHistory: history, ...(['cancelled','rejected'].includes(update.status) && current.payment.status === 'paid' ? {payment: {...current.payment, status: 'refunded' as const}} : {}) }));
    const service = await firstValueFrom(this.api.getService(saved.serviceId));
    return this.toBooking(saved, service);
  }

  async payBooking(id: string): Promise<Booking> {
    const current = await firstValueFrom(this.api.getBooking(id));
    if (current.userId !== this.auth.requireAccount(['customer']).id) throw new Error('This booking does not belong to your account.');
    if (current.status !== 'confirmed') throw new Error('Payment is available after provider confirmation.');
    const saved = current.payment.status === 'paid' ? current : await firstValueFrom(this.api.updateBooking(id, {payment: {status: 'paid', isMock: true}}));
    return this.toBooking(saved, await firstValueFrom(this.api.getService(saved.serviceId)));
  }

  async getSuggestedPackage(guestCount: number): Promise<{ title: string; items: Offering[]; estimatedTotal: number }> {
    const items = (await this.getOfferings()).filter((offering) => !offering.minimumGuests || offering.minimumGuests <= guestCount).slice(0, 3);
    const estimatedTotal = items.reduce((total, offering) => total + (offering.priceUnit === 'person' ? offering.priceFrom * guestCount : offering.priceFrom), 0);
    return { title: guestCount > 120 ? 'Large Event Starter Package' : 'Balanced Event Starter Package', items, estimatedTotal };
  }

  private async ownedServiceCompany(companyId: string) {
    const user = this.auth.requireAccount(['serviceProvider']);
    const company = await this.getCompany(companyId);
    if (company.ownerId !== user.id || company.status !== 'approved' || !['serviceProvider','both'].includes(company.businessType)) throw new Error('This company does not belong to your service-provider account.');
    return company;
  }

  private async listBookingViews(filters: { userId?: string; companyId?: string }): Promise<Booking[]> {
    const bookings = (await firstValueFrom(this.api.listBookings(filters).pipe(timeout({ first: 10000 })))).filter(b => (!filters.userId || b.userId === filters.userId) && (!filters.companyId || b.companyId === filters.companyId));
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
    const companyNames = await Promise.all(companyIds.map(async (id) => [id, readableName((await this.getCompanyRecord(id))?.name) || 'Company unavailable'] as const));
    const companyNameById = new Map(companyNames);
    return bookings.map((booking) => this.toBooking(booking, byId.get(booking.serviceId), companyNameById.get(booking.companyId)));
  }

  private async toOfferingWithCompany(service: ApiService): Promise<Offering> {
    const company = await this.getCompanyRecord(service.companyId);
    return this.toOffering(service, readableName(company?.name) || 'Company unavailable', company);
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
      createdAt: service.createdAt,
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

  private toBooking(booking: ApiBooking, service?: ApiService, companyName = 'Company unavailable'): Booking {
    const packageSnapshot = booking.packageSnapshot;
    const serviceComponents = Array.isArray(packageSnapshot['serviceItems'])
      ? (packageSnapshot['serviceItems'] as { name?: string; price?: number }[]).map(item => `${item.name || 'Service'}${Number(item.price) > 0 ? ` · ${Number(item.price).toFixed(2)} JOD` : ''}`)
      : [];
    const equipmentComponents = Array.isArray(packageSnapshot['equipmentItems'])
      ? (packageSnapshot['equipmentItems'] as { name?: string; quantity?: number; unitPrice?: number }[]).map(item => `${item.name || 'Equipment'} × ${item.quantity || 0}${Number(item.unitPrice) > 0 ? ` · ${(Number(item.unitPrice) * Number(item.quantity || 0)).toFixed(2)} JOD` : ''}`)
      : [];
    return {
      id: booking.id,
      serviceId: booking.serviceId,
      bookingType: service?.type === 'package' ? 'package' : service ? this.toViewKind(service.type) : booking.bookingType,
      offeringTitle: readableName(service?.name) || readableName(packageSnapshot['name']) || 'Booking',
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
      packageComponents: [...serviceComponents, ...equipmentComponents],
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
      payment: booking.payment,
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
