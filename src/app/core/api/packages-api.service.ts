import { inject, Injectable } from '@angular/core';
import { firstValueFrom, catchError, of, throwError } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { CompaniesApiService } from './companies-api.service';
import { MemberFiveApiService } from '../../features/services/data-access/member-five-api.service';
import { ApiService } from '../../features/services/data-access/member-five-api.contract';
import { ProductService } from '../../features/marketplace/data-access/product.service';
import { Product } from '../../features/marketplace/data-access/marketplace.models';
import { SellerProductService } from '../../features/seller/data-access/seller-product.service';
import { AvailabilityBlock } from '../../features/rentals/data-access/rental-api.models';
export interface EquipmentPackageItem {
  productId: string;
  quantity: number;
  unitPrice?: number;
  name?: string;
  offerType?: 'sale' | 'rent';
}
export interface MarketplacePackage {
  id: string;
  name: string;
  description: string;
  company: string;
  companyId: string;
  serviceId: string;
  packageId: string | null;
  kind: 'service' | 'venue' | 'catering' | 'equipment' | 'bundle';
  price: number;
  image: string;
  products: { product: Product; quantity: number; unitPrice?: number }[];
  services: { id: string; name: string; type: string; price: number }[];
}
export interface BundleBookingRequest { eventType: string; bookingDate: string; startTime: string; endTime: string; guestsCount: number; location: string; notes: string; eventId?: string | null; }
@Injectable({ providedIn: 'root' })
export class PackagesApiService {
  private api = inject(MemberFiveApiService);
  private companies = inject(CompaniesApiService);
  private catalog = inject(ProductService);
  private seller = inject(SellerProductService);
  private auth = inject(AuthService);
  async requestBundle(bundleId: string, request: BundleBookingRequest) {
    await this.auth.ready;
    const customer = this.auth.requireAccount(['customer']);
    const [bundles, companies, allBookings] = await Promise.all([
      this.services(),
      firstValueFrom(this.companies.getApproved()),
      firstValueFrom(this.api.listBookings({ userId: customer.id })),
    ]);
    const bundle = bundles.find(item => item.id === bundleId && item.type === 'package' && item.status === 'active');
    if (!bundle || !companies.some(company => company.id === bundle.companyId)) throw new Error('This package is no longer available.');
    if (request.eventId) {
      const events = await firstValueFrom(this.api.listEventsByUser(customer.id));
      if (!events.some(event => String(event.id) === String(request.eventId) && event.userId === customer.id))
        throw new Error('Select an event belonging to your account.');
    }
    if (!request.eventType.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(request.bookingDate) || request.bookingDate < new Date().toLocaleDateString('en-CA') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(request.startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(request.endTime) || request.endTime <= request.startTime || !Number.isSafeInteger(request.guestsCount) || request.guestsCount < 1 || !request.location.trim()) throw new Error('Complete the event date, time, guest count, and location.');
    const details = bundle.serviceDetails || {};
    const serviceItems = Array.isArray(details['serviceItems']) ? details['serviceItems'] : [];
    const equipmentItems = Array.isArray(details['equipmentItems']) ? details['equipmentItems'] : [];
    if (!serviceItems.length && !equipmentItems.length) throw new Error('This package has no active components.');
    if (allBookings.some(b => b.serviceId === bundle.id && ['pending', 'confirmed', 'in-progress'].includes(b.status)))
      throw new Error('You already have an active request for this package. Track it in My Bookings.');
    const [activeServices, companyBookings, availability] = await Promise.all([
      this.services(bundle.companyId),
      firstValueFrom(this.api.listBookings({ companyId: bundle.companyId })),
      firstValueFrom(this.api.listAvailability().pipe(catchError(e => e.status === 404 ? of([] as AvailabilityBlock[]) : throwError(() => e)))),
    ]);
    for (const item of serviceItems as { serviceId: string }[]) {
      const service = activeServices.find(s => s.id === item.serviceId && s.status === 'active');
      if (!service) throw new Error('A service in this package is no longer available.');
      if (service.type === 'venue' && service.capacity && request.guestsCount > service.capacity) throw new Error(`${service.name} cannot host this many guests.`);
      if (service.type === 'catering' && service.minimumGuests && request.guestsCount < service.minimumGuests) throw new Error(`${service.name} requires at least ${service.minimumGuests} guests.`);
      if (availability.some(block => block.status === 'active' && block.resourceId === service.id && block.resourceType === service.type && block.startDate <= request.bookingDate && block.endDate >= request.bookingDate && (!block.startTime || !block.endTime || (request.startTime < block.endTime && request.endTime > block.startTime))))
        throw new Error(`${service.name} is unavailable at the selected date and time.`);
      if (companyBookings.some(b => b.serviceId === service.id && b.bookingDate === request.bookingDate && ['pending', 'confirmed', 'in-progress'].includes(b.status) && request.startTime < b.endTime && request.endTime > b.startTime))
        throw new Error(`${service.name} already has a booking during that time.`);
    }
    const currentProducts = await firstValueFrom(this.catalog.getProducts());
    for (const item of equipmentItems as EquipmentPackageItem[]) {
      const product = currentProducts.find(p => p.id === item.productId && p.companyId === bundle.companyId && p.status === 'active');
      if (!product || !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > product.quantity)
        throw new Error('A package equipment item is no longer available in the required quantity.');
      const blockedQuantity = availability.filter(block => block.status === 'active' && block.resourceType === 'product' && block.resourceId === item.productId && block.startDate <= request.bookingDate && block.endDate >= request.bookingDate).reduce((sum, block) => sum + (block.blockedQuantity == null ? product.quantity : block.blockedQuantity), 0);
      if (product.quantity - blockedQuantity < item.quantity)
        throw new Error(`${product.name} is unavailable on the selected date.`);
    }
    return firstValueFrom(this.api.createBooking({
      bookingNumber: `MNS-${Date.now()}`, userId: customer.id, companyId: bundle.companyId, serviceId: bundle.id,
      eventId: request.eventId || null, bookingType: 'package', packageId: null,
      packageSnapshot: { name: bundle.name, description: bundle.description, serviceItems, equipmentItems, estimatedPrice: Number(bundle.price || 0) },
      eventType: request.eventType.trim(), bookingDate: request.bookingDate, startTime: request.startTime, endTime: request.endTime,
      guestsCount: request.guestsCount, location: { city: request.location.trim() }, specialRequirements: request.notes.trim(),
      totalPrice: Number(bundle.price || 0), payment: { status: 'unpaid', isMock: true }, status: 'pending',
      statusHistory: [{ status: 'pending', changedAt: new Date().toISOString(), changedBy: customer.id, note: 'Composite package request' }], createdAt: new Date().toISOString(),
    }));
  }
  private services(companyId?: string) {
    return firstValueFrom(
      this.api
        .listServices(companyId ? { companyId } : { status: 'active' })
        .pipe(catchError((e) => (e.status === 404 ? of([]) : throwError(() => e)))),
    );
  }
  async list(): Promise<MarketplacePackage[]> {
    const [services, companies, products] = await Promise.all([
      this.services(),
      firstValueFrom(this.companies.getApproved()),
      firstValueFrom(this.catalog.getProducts()),
    ]);
    const result: MarketplacePackage[] = [];
    for (const s of services.filter(
      (s) => s.status === 'active' && companies.some((c) => c.id === s.companyId),
    )) {
      const company = companies.find((c) => c.id === s.companyId)!;
      if (
        s.type === 'package' &&
        (Array.isArray(s.serviceDetails?.['equipmentItems']) ||
          Array.isArray(s.serviceDetails?.['serviceItems']))
      ) {
        const items = (s.serviceDetails['equipmentItems'] as EquipmentPackageItem[]).map((i) => ({
          product: products.find((p) => p.id === i.productId && p.companyId === s.companyId),
          quantity: i.quantity,
          unitPrice: i.unitPrice,
        }));
        const serviceItems = Array.isArray(s.serviceDetails['serviceItems'])
          ? (s.serviceDetails['serviceItems'] as {
              serviceId: string;
              name: string;
              type: string;
              price: number;
              pricingType?: string;
            }[])
          : [];
        if (items.some((i) => !i.product || !Number.isSafeInteger(i.quantity) || i.quantity < 1))
          continue;
        const matched = items as { product: Product; quantity: number; unitPrice?: number }[];
        const cleanServices = serviceItems.filter((item) =>
          services.some(
            (service) =>
              service.id === item.serviceId &&
              service.companyId === s.companyId &&
              service.status === 'active',
          ),
        );
        if (!matched.length && !cleanServices.length) continue;
        result.push({
          id: s.id,
          name: s.name,
          description: s.description,
          company: company.name,
          companyId: s.companyId,
          serviceId: s.id,
          packageId: null,
          kind: cleanServices.length ? 'bundle' : 'equipment',
          price: Number(s.price || 0) ||
            cleanServices.reduce((n, item) => n + Number(item.price || 0), 0) +
            matched.reduce(
              (n, i) =>
                n +
                ((i.unitPrice || 0) > 0 ? i.unitPrice! : i.product.offerType === 'sale'
                  ? i.product.salePrice
                  : i.product.dailyRentalPrice) *
                  i.quantity,
              0,
            ),
          image: s.images?.[0] || matched[0]?.product?.imageUrl || '',
          products: matched,
          services: cleanServices.map((item) => ({
            id: item.serviceId,
            name: item.name,
            type: item.type,
            price: Number(item.price || 0),
          })),
        });
      } else if (['service', 'venue', 'catering'].includes(s.type))
        for (const p of Array.isArray(s.packages) ? s.packages : []) {
          if (!p.name || !Number.isFinite(p.price) || p.price <= 0) continue;
          result.push({
            id: s.id + ':' + p.id,
            name: p.name,
            description: s.description,
            company: company.name,
            companyId: s.companyId,
            serviceId: s.id,
            packageId: p.id,
            kind: s.type as 'service' | 'venue' | 'catering',
            price: p.price,
            image: s.images?.[0] || '',
            products: [],
            services: [],
          });
        }
    }
    return result;
  }
  async owned() {
    await this.auth.ready;
    const actor = this.auth.requireAccount(['equipmentOwner', 'serviceProvider']);
    const company = await firstValueFrom(this.companies.getByOwner(actor.id));
    if (!company || company.status !== 'approved' || company.ownerId !== actor.id)
      throw new Error('An approved company is required.');
    const availability = await firstValueFrom(
      this.api
        .listAvailability()
        .pipe(
          catchError((e) =>
            e.status === 404 ? of([] as AvailabilityBlock[]) : throwError(() => e),
          ),
        ),
    );
    return {
      actor,
      company,
      services: (await this.services(company.id)).filter((s) => s.companyId === company.id),
      products: (actor.role === 'equipmentOwner'
        ? await firstValueFrom(this.seller.getProducts())
        : await firstValueFrom(this.catalog.getProducts())
      ).filter((p) => p.companyId === company.id),
      categories: await firstValueFrom(this.catalog.getCategories()),
      availability: availability.filter(
        (block) => block.companyId === company.id && block.status === 'active',
      ),
    };
  }
  async saveEquipment(
    name: string,
    description: string,
    items: EquipmentPackageItem[],
    eventDate = '',
    serviceItems: {
      serviceId: string;
      name: string;
      type: string;
      price: number;
      pricingType: string;
    }[] = [],
    price = 0,
    eventType = '',
    guests = 0,
    packageImages?: string[],
  ) {
    const { actor, company, products } = await this.owned();
    if (!['equipmentOwner', 'serviceProvider'].includes(actor.role))
      throw new Error('Your role cannot access this section.');
    if (
      !name.trim() ||
      !description.trim() ||
      (!items.length && !serviceItems.length) ||
      !Number.isFinite(price) || price <= 0 || !eventType.trim() || !Number.isSafeInteger(guests) || guests < 1 ||
      serviceItems.some(item => !Number.isFinite(item.price) || item.price <= 0) ||
      items.some(
        (i) =>
          !Number.isSafeInteger(i.quantity) ||
          i.quantity < 1 ||
          !Number.isFinite(i.unitPrice) || Number(i.unitPrice) <= 0 ||
          !products.some(
            (p) => p.id === i.productId && p.status === 'active' && i.quantity <= p.quantity,
          ),
      )
    )
      throw new Error('Choose published equipment and positive whole quantities.');
    const { services } = await this.owned();
    if (
      serviceItems.some(
        (item) =>
          !Number.isFinite(item.price) || item.price <= 0 ||
          !services.some(
            (service) =>
              service.id === item.serviceId &&
              service.status === 'active' &&
              ['service', 'venue', 'catering'].includes(service.type),
          ),
      )
    )
      throw new Error('A selected service is no longer active or does not belong to your company.');
    const first = products.find((p) => p.id === items[0]?.productId);
    const firstService = services.find((s) => s.id === serviceItems[0]?.serviceId);
    return firstValueFrom(
      this.api.createService({
        companyId: company.id,
        categoryId: first?.categoryId || '',
        name: name.trim(),
        description: description.trim(),
        type: 'package',
        images: packageImages ?? [first?.imageUrl || firstService?.images?.[0]].filter((image): image is string => !!image),
        price,
        pricingType: 'fixed',
        location: { city: company.location.city || '' },
        capacity: null,
        minimumGuests: null,
        amenities: [],
        menu: [],
        packages: [],
        supportedEventTypes: [],
        serviceDetails: {
          equipmentItems: items,
          serviceItems,
          packageEventDate: eventDate || null,
          packageEventType: eventType.trim(),
          packageGuests: guests,
        },
        bookingTerms: {},
        status: 'draft',
        createdAt: new Date().toISOString(),
        tags: [],
        venueDimensions: null,
        equipmentIncluded: [],
        sustainabilityDetails: {},
      }),
    );
  }
  async publishEquipment(serviceId: string) {
    const { actor, company, services } = await this.owned();
    if (!['equipmentOwner', 'serviceProvider'].includes(actor.role))
      throw new Error('Your role cannot publish this package.');
    const draft = services.find(
      (item) => item.id === serviceId && item.type === 'package' && item.status === 'draft',
    );
    const items = draft?.serviceDetails?.['equipmentItems'];
    const serviceItems = draft?.serviceDetails?.['serviceItems'];
    if (
      !draft ||
      !Array.isArray(items) ||
      !Array.isArray(serviceItems) ||
          (!items.length && !serviceItems.length) ||
      !Number.isFinite(draft.price) || draft.price <= 0 ||
      draft.companyId !== company.id
    )
      throw new Error('This package draft is incomplete or no longer belongs to your company.');
    if ((serviceItems as { serviceId: string; price: number }[]).some(item =>
      !Number.isFinite(item.price) || item.price <= 0 ||
      !services.some(service => service.id === item.serviceId && service.companyId === company.id && service.status === 'active' && ['service', 'venue', 'catering'].includes(service.type))))
      throw new Error('A service in the package is no longer active or has an invalid price.');
    const { products, availability } = await this.owned();
    if (
      items.some((entry) => {
        const item = entry as EquipmentPackageItem;
        const product = products.find((p) => p.id === item.productId && p.status === 'active');
        return (
          !product ||
          !Number.isSafeInteger(item.quantity) ||
          item.quantity < 1 ||
          !Number.isFinite(item.unitPrice) || Number(item.unitPrice) <= 0 ||
          item.quantity > product.quantity
        );
      })
    )
      throw new Error('A selected product is no longer active or has insufficient stock.');
    const eventDate =
      typeof draft.serviceDetails['packageEventDate'] === 'string'
        ? draft.serviceDetails['packageEventDate']
        : '';
    if (
      availability.some(
        (block) =>
          block.resourceType === 'product' &&
          (items as EquipmentPackageItem[]).some((item) => item.productId === block.resourceId) &&
          (!eventDate || (block.startDate <= eventDate && block.endDate >= eventDate)),
      )
    )
      throw new Error(
        'A linked product has a calendar block. Review availability before publishing.',
      );
    return firstValueFrom(this.api.updateService(serviceId, { status: 'active' }));
  }
  async updateEquipmentDraft(
    serviceId: string,
    name: string,
    description: string,
    items: EquipmentPackageItem[],
    eventDate: string,
    serviceItems: { serviceId: string; name: string; type: string; price: number; pricingType: string }[],
    price: number,
    eventType: string,
    guests: number,
    packageImages?: string[],
  ) {
    const { actor, company, services, products } = await this.owned();
    const draft = services.find(s => s.id === serviceId && s.type === 'package' && s.status === 'draft');
    if (!['equipmentOwner', 'serviceProvider'].includes(actor.role) || !draft || draft.companyId !== company.id)
      throw new Error('This package draft is unavailable or does not belong to your company.');
    if (!name.trim() || !description.trim() || !Number.isFinite(price) || price <= 0 || !eventType.trim() || !Number.isSafeInteger(guests) || guests < 1 || (!items.length && !serviceItems.length))
      throw new Error('Add event type, guest count, package name, description, components, and a positive total price.');
    if (items.some(i => !Number.isSafeInteger(i.quantity) || i.quantity < 1 || !Number.isFinite(i.unitPrice) || Number(i.unitPrice) <= 0 || !products.some(p => p.id === i.productId && p.status === 'active' && i.quantity <= p.quantity)))
      throw new Error('A selected equipment item has an invalid price or quantity.');
    if (serviceItems.some(i => !Number.isFinite(i.price) || i.price <= 0 || !services.some(s => s.id === i.serviceId && s.companyId === company.id && s.status === 'active' && ['service', 'venue', 'catering'].includes(s.type))))
      throw new Error('A selected service is inactive or has an invalid package price.');
    const firstProduct = products.find(p => p.id === items[0]?.productId);
    const firstService = services.find(s => s.id === serviceItems[0]?.serviceId);
    return firstValueFrom(this.api.updateService(serviceId, {
      name: name.trim(), description: description.trim(), price,
      images: packageImages ?? [firstProduct?.imageUrl || firstService?.images?.[0]].filter((image): image is string => !!image),
      serviceDetails: { ...draft.serviceDetails, equipmentItems: items, serviceItems, packageEventDate: eventDate || null, packageEventType: eventType.trim(), packageGuests: guests },
    }));
  }
  async saveServiceDraft(
    serviceId: string,
    name: string,
    description: string,
    price: number,
    equipmentItems: EquipmentPackageItem[],
    eventDate = '',
  ) {
    const { actor, company, services, products, availability } = await this.owned();
    if (actor.role !== 'serviceProvider')
      throw new Error('Your role cannot create a service package.');
    const service = services.find(
      (s) =>
        s.id === serviceId &&
        ['service', 'venue', 'catering'].includes(s.type) &&
        s.status === 'active',
    );
    if (!service || !name.trim() || !description.trim() || !Number.isFinite(price) || price <= 0)
      throw new Error(
        'Choose an active service and enter a package name, description, and positive price.',
      );
    if (
      equipmentItems.some(
        (item) =>
          !Number.isSafeInteger(item.quantity) ||
          item.quantity < 1 ||
          !products.some(
            (p) => p.id === item.productId && p.status === 'active' && item.quantity <= p.quantity,
          ),
      )
    )
      throw new Error('A selected equipment item is no longer active or has insufficient stock.');
    if (
      availability.some(
        (block) =>
          equipmentItems.some((item) => item.productId === block.resourceId) &&
          block.resourceType === 'product' &&
          (!eventDate || (block.startDate <= eventDate && block.endDate >= eventDate)),
      )
    )
      throw new Error(
        'A selected product is blocked on the chosen event date. Choose another date or item.',
      );
    const previous = Array.isArray(service.serviceDetails?.['packageBuilderDrafts'])
      ? (service.serviceDetails['packageBuilderDrafts'] as Record<string, unknown>[])
      : [];
    const draft = {
      id: crypto.randomUUID(),
      name: name.trim(),
      description: description.trim(),
      price,
      pricingType: service.pricingType,
      equipmentItems,
      eventDate: eventDate || null,
      createdAt: new Date().toISOString(),
    };
    return firstValueFrom(
      this.api.updateService(serviceId, {
        serviceDetails: { ...service.serviceDetails, packageBuilderDrafts: [...previous, draft] },
      }),
    );
  }

  async publishServiceDraft(serviceId: string, draftId: string) {
    const { actor, company, services, products, availability } = await this.owned();
    if (actor.role !== 'serviceProvider') throw new Error('Your role cannot publish this package.');
    const service = services.find(
      (s) =>
        s.id === serviceId &&
        s.companyId === company.id &&
        ['service', 'venue', 'catering'].includes(s.type) &&
        s.status === 'active',
    );
    const drafts = Array.isArray(service?.serviceDetails?.['packageBuilderDrafts'])
      ? (service!.serviceDetails['packageBuilderDrafts'] as Record<string, unknown>[])
      : [];
    const draft = drafts.find((item) => item['id'] === draftId);
    if (
      !service ||
      !draft ||
      typeof draft['name'] !== 'string' ||
      typeof draft['description'] !== 'string' ||
      !Number.isFinite(Number(draft['price'])) ||
      Number(draft['price']) <= 0
    )
      throw new Error('This package draft is incomplete or no longer belongs to your company.');
    const equipmentItems = Array.isArray(draft['equipmentItems'])
      ? (draft['equipmentItems'] as EquipmentPackageItem[])
      : [];
    if (
      equipmentItems.some(
        (item) =>
          !Number.isSafeInteger(item.quantity) ||
          item.quantity < 1 ||
          !products.some(
            (p) => p.id === item.productId && p.status === 'active' && item.quantity <= p.quantity,
          ),
      )
    )
      throw new Error('A selected equipment item is no longer active or has insufficient stock.');
    const eventDate = typeof draft['eventDate'] === 'string' ? draft['eventDate'] : '';
    if (
      availability.some(
        (block) =>
          equipmentItems.some((item) => item.productId === block.resourceId) &&
          block.resourceType === 'product' &&
          (!eventDate || (block.startDate <= eventDate && block.endDate >= eventDate)),
      )
    )
      throw new Error(
        'A selected product is blocked on the chosen event date. Review the draft and calendar.',
      );
    const id = String(draft['id']);
    const packageDetails =
      service.serviceDetails['packageDetails'] &&
      typeof service.serviceDetails['packageDetails'] === 'object'
        ? (service.serviceDetails['packageDetails'] as Record<string, unknown>)
        : {};
    const includes = equipmentItems.map((item) => {
      const product = products.find((p) => p.id === item.productId)!;
      return `${item.quantity} × ${product.name}`;
    });
    return firstValueFrom(
      this.api.updateService(serviceId, {
        packages: [
          ...(service.packages || []),
          {
            id,
            name: String(draft['name']),
            price: Number(draft['price']),
            pricingType: service.pricingType,
          },
        ],
        serviceDetails: {
          ...service.serviceDetails,
          packageBuilderDrafts: drafts.filter((item) => item['id'] !== id),
          packageDetails: {
            ...packageDetails,
            [id]: { description: String(draft['description']), includes, equipmentItems },
          },
        },
      }),
    );
  }
  async removeServiceDraft(serviceId: string, draftId: string) {
    const { actor, company, services } = await this.owned();
    if (actor.role !== 'serviceProvider')
      throw new Error('Your role cannot remove this package draft.');
    const service = services.find(
      (item) =>
        item.id === serviceId &&
        item.companyId === company.id &&
        ['service', 'venue', 'catering'].includes(item.type),
    );
    const drafts = Array.isArray(service?.serviceDetails?.['packageBuilderDrafts'])
      ? (service!.serviceDetails['packageBuilderDrafts'] as Record<string, unknown>[])
      : [];
    if (!service || !drafts.some((item) => item['id'] === draftId))
      throw new Error('This package draft does not belong to your company.');
    return firstValueFrom(
      this.api.updateService(serviceId, {
        serviceDetails: {
          ...service.serviceDetails,
          packageBuilderDrafts: drafts.filter((item) => item['id'] !== draftId),
        },
      }),
    );
  }
  async saveService(serviceId: string, name: string, price: number) {
    const { actor, services } = await this.owned();
    if (actor.role !== 'serviceProvider') throw new Error('Your role cannot access this section.');
    const service = services.find(
      (s) => s.id === serviceId && ['service', 'venue', 'catering'].includes(s.type),
    );
    if (!service || !name.trim() || !Number.isFinite(price) || price <= 0)
      throw new Error('Choose your service and a valid package name and price.');
    return firstValueFrom(
      this.api.updateService(serviceId, {
        packages: [
          ...(service.packages || []),
          { id: crypto.randomUUID(), name: name.trim(), price, pricingType: service.pricingType },
        ],
      }),
    );
  }
  async remove(serviceId: string, packageId: string | null) {
    const { actor, company, services } = await this.owned();
    const service = services.find((s) => s.id === serviceId);
    if (!service || service.companyId !== company.id)
      throw new Error('This package does not belong to your company.');
    if (['equipmentOwner', 'serviceProvider'].includes(actor.role) && service.type === 'package') {
      if (service.status === 'draft') return firstValueFrom(this.api.deleteService(serviceId));
      const bookings = await firstValueFrom(this.api.listBookings({ companyId: company.id }));
      if (
        bookings.some(
          (booking) =>
            booking.serviceId === serviceId &&
            ['pending', 'confirmed', 'in-progress'].includes(booking.status),
        )
      )
        throw new Error('Complete or cancel active package bookings before archiving it.');
      return firstValueFrom(
        this.api.updateService(serviceId, {
          status: 'draft',
          serviceDetails: { ...service.serviceDetails, archivedAt: new Date().toISOString() },
        }),
      );
    }
    if (actor.role !== 'serviceProvider' || !packageId)
      throw new Error('This package does not belong to your company.');
    const bookings = await firstValueFrom(this.api.listBookings({ companyId: company.id }));
    if (
      bookings.some(
        (b) =>
          b.serviceId === serviceId &&
          b.packageId === packageId &&
          ['pending', 'confirmed', 'in-progress'].includes(b.status),
      )
    )
      throw new Error('Finish active package bookings before removing this option.');
    return firstValueFrom(
      this.api.updateService(serviceId, {
        packages: service.packages.filter((p) => p.id !== packageId),
      }),
    );
  }
}
