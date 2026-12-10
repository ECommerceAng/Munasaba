import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, catchError, of, throwError } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { CompaniesApiService } from '@core/api/companies-api.service';
import { OrdersApiService } from '@core/api/orders-api.service';
import { SalesOrder } from '@core/models/order.model';
import { Company } from '@core/models/user.model';
import { environment } from '../../../../environments/environment';
import { RentalService } from '../../rentals/data-access/rental.service';
import { AvailabilityBlock, Rental } from '../../rentals/data-access/rental-api.models';
import { Product } from '../../marketplace/data-access/marketplace.models';
import { MemberFiveApiService } from '../../services/data-access/member-five-api.service';
import { ApiBooking, ApiService } from '../../services/data-access/member-five-api.contract';
import { SellerProductService } from './seller-product.service';

export interface SupplierSnapshot {
  company: Company;
  products: Product[];
  orders: SalesOrder[];
  rentals: Rental[];
  services: ApiService[];
  bookings: ApiBooking[];
  blocks: AvailabilityBlock[];
}
export function supplierRevenue(data: SupplierSnapshot) {
  const sales = data.orders
    .filter((o) => o.payment?.status === 'paid')
    .reduce((n, o) => n + Number(o.totalPrice || 0), 0);
  const rentals = data.rentals
    .filter((r) => r.payment?.status === 'paid')
    .reduce(
      (n, r) =>
        n +
        Math.max(0, Number(r.payment.paidAmount ?? r.totalPrice) - Number(r.securityDeposit || 0)),
      0,
    );
  const bookings = data.bookings
    .filter((b) => b.payment?.status === 'paid')
    .reduce((n, b) => n + Number(b.totalPrice || 0), 0);
  return { sales, rentals, bookings, total: sales + rentals + bookings };
}
@Injectable({ providedIn: 'root' })
export class SupplierWorkspaceService {
  private auth = inject(AuthService);
  private companies = inject(CompaniesApiService);
  private orders = inject(OrdersApiService);
  private rentals = inject(RentalService);
  private products = inject(SellerProductService);
  private api = inject(MemberFiveApiService);
  private http = inject(HttpClient);
  async company() {
    await this.auth.ready;
    const actor = this.auth.requireAccount(['equipmentOwner', 'serviceProvider']);
    const company = await firstValueFrom(this.companies.getByOwner(actor.id));
    if (!company || company.ownerId !== actor.id || company.status !== 'approved')
      throw new Error('An approved company is required.');
    return company;
  }
  async load(): Promise<SupplierSnapshot> {
    const company = await this.company();
    const actor = this.auth.requireAccount(['equipmentOwner', 'serviceProvider']);
    const owner = actor.role === 'equipmentOwner';
    const [products, orders, rentals, services, bookings, blocks] = await Promise.all([
      owner ? firstValueFrom(this.products.getProducts()) : Promise.resolve([]),
      owner ? this.orders.mine(true) : Promise.resolve([]),
      owner
        ? firstValueFrom(this.rentals.listRentals({ companyId: company.id }))
        : Promise.resolve([]),
      owner
        ? Promise.resolve([])
        : firstValueFrom(
            this.api
              .listServices({ companyId: company.id })
              .pipe(catchError((e) => (e.status === 404 ? of([]) : throwError(() => e)))),
          ),
      owner
        ? Promise.resolve([])
        : firstValueFrom(this.api.listBookings({ companyId: company.id })),
      firstValueFrom(this.api.listAvailability()),
    ]);
    if (this.auth.requireAccount([actor.role]).id !== actor.id)
      throw new Error('The account changed. Please try again.');
    return {
      company,
      products,
      orders: orders.filter((o) => o.companyId === company.id),
      rentals: rentals.filter((r) => r.companyId === company.id),
      services: services.filter((s) => s.companyId === company.id),
      bookings: bookings.filter((b) => b.companyId === company.id),
      blocks: blocks.filter((b) => b.companyId === company.id && b.status === 'active'),
    };
  }
  async block(
    serviceId: string,
    startDate: string,
    endDate: string,
    startTime: string,
    endTime: string,
  ) {
    const actor = this.auth.requireAccount(['serviceProvider']);
    const company = await this.company();
    const service = await firstValueFrom(this.api.getService(serviceId));
    if (service.companyId !== company.id || service.type === 'package')
      throw new Error('Select one of your company’s services.');
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(endDate) ||
      startDate < new Date().toLocaleDateString('en-CA') ||
      endDate < startDate ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime) ||
      endTime <= startTime
    )
      throw new Error('Choose valid dates and times.');
    if (this.auth.requireAccount(['serviceProvider']).id !== actor.id)
      throw new Error('The account changed. Please try again.');
    return firstValueFrom(
      this.http.post<AvailabilityBlock>(environment.apiUrls.availability, {
        companyId: company.id,
        resourceId: serviceId,
        resourceType: service.type,
        startDate,
        endDate,
        startTime,
        endTime,
        blockedQuantity: null,
        reason: 'closed',
        status: 'active',
        createdAt: new Date().toISOString(),
      }),
    );
  }
  async unblock(id: string) {
    this.auth.requireAccount(['serviceProvider']);
    const company = await this.company();
    const block = await firstValueFrom(
      this.http.get<AvailabilityBlock>(
        environment.apiUrls.availability + '/' + encodeURIComponent(id),
      ),
    );
    if (block.companyId !== company.id || block.resourceType === 'product')
      throw new Error('This availability record does not belong to your company.');
    return firstValueFrom(
      this.http.put(environment.apiUrls.availability + '/' + encodeURIComponent(id), {
        status: 'cancelled',
      }),
    );
  }
}
