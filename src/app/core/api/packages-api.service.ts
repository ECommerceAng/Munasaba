import { inject, Injectable } from '@angular/core';
import { firstValueFrom, catchError, of, throwError } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { CompaniesApiService } from './companies-api.service';
import { MemberFiveApiService } from '../../features/services/data-access/member-five-api.service';
import { ApiService } from '../../features/services/data-access/member-five-api.contract';
import { ProductService } from '../../features/marketplace/data-access/product.service';
import { Product } from '../../features/marketplace/data-access/marketplace.models';
import { SellerProductService } from '../../features/seller/data-access/seller-product.service';
export interface EquipmentPackageItem {
  productId: string;
  quantity: number;
}
export interface MarketplacePackage {
  id: string;
  name: string;
  description: string;
  company: string;
  companyId: string;
  serviceId: string;
  packageId: string | null;
  kind: 'service' | 'venue' | 'catering' | 'equipment';
  price: number;
  image: string;
  products: { product: Product; quantity: number }[];
}
@Injectable({ providedIn: 'root' })
export class PackagesApiService {
  private api = inject(MemberFiveApiService);
  private companies = inject(CompaniesApiService);
  private catalog = inject(ProductService);
  private seller = inject(SellerProductService);
  private auth = inject(AuthService);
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
      if (s.type === 'package' && Array.isArray(s.serviceDetails?.['equipmentItems'])) {
        const items = (s.serviceDetails['equipmentItems'] as EquipmentPackageItem[]).map((i) => ({
          product: products.find((p) => p.id === i.productId && p.companyId === s.companyId),
          quantity: i.quantity,
        }));
        if (
          !items.length ||
          items.some((i) => !i.product || !Number.isSafeInteger(i.quantity) || i.quantity < 1)
        )
          continue;
        const matched = items as { product: Product; quantity: number }[];
        result.push({
          id: s.id,
          name: s.name,
          description: s.description,
          company: company.name,
          companyId: s.companyId,
          serviceId: s.id,
          packageId: null,
          kind: 'equipment',
          price: matched
            .filter((i) => i.product.offerType === 'sale')
            .reduce((n, i) => n + i.product.salePrice * i.quantity, 0),
          image: s.images?.[0] || matched[0].product.imageUrl,
          products: matched,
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
    return {
      actor,
      company,
      services: (await this.services(company.id)).filter((s) => s.companyId === company.id),
      products:
        actor.role === 'equipmentOwner' ? await firstValueFrom(this.seller.getProducts()) : [],
    };
  }
  async saveEquipment(name: string, description: string, items: EquipmentPackageItem[]) {
    const { actor, company, products } = await this.owned();
    if (actor.role !== 'equipmentOwner') throw new Error('Your role cannot access this section.');
    if (
      !name.trim() ||
      !description.trim() ||
      !items.length ||
      items.some(
        (i) =>
          !Number.isSafeInteger(i.quantity) ||
          i.quantity < 1 ||
          !products.some((p) => p.id === i.productId && p.status === 'active'),
      )
    )
      throw new Error('Choose published equipment and positive whole quantities.');
    const first = products.find((p) => p.id === items[0].productId)!;
    return firstValueFrom(
      this.api.createService({
        companyId: company.id,
        categoryId: first.categoryId || '',
        name: name.trim(),
        description: description.trim(),
        type: 'package',
        images: [first.imageUrl].filter(Boolean),
        price: 0,
        pricingType: 'fixed',
        location: { city: company.location.city || '' },
        capacity: null,
        minimumGuests: null,
        amenities: [],
        menu: [],
        packages: [],
        supportedEventTypes: [],
        serviceDetails: { equipmentItems: items },
        bookingTerms: {},
        status: 'active',
        createdAt: new Date().toISOString(),
        tags: [],
        venueDimensions: null,
        equipmentIncluded: [],
        sustainabilityDetails: {},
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
    if (actor.role === 'equipmentOwner' && service.type === 'package')
      return firstValueFrom(this.api.updateService(serviceId, { status: 'draft' }));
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
