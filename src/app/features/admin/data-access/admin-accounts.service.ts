import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { UsersApiService } from '@core/api/users-api.service';
import { AppUser, Company } from '@core/models/user.model';
import { environment } from '../../../../environments/environment';
import { forkJoin, switchMap, throwError, timeout } from 'rxjs';

/** Admin-only operations; shared authentication APIs remain unchanged. */
@Injectable({ providedIn: 'root' })
export class AdminUsersApiService {
  private readonly http = inject(HttpClient);
  private readonly users = inject(UsersApiService);
  private readonly url = `${environment.api.accounts}/users`;
  list() { return this.http.get<AppUser[]>(this.url); }
  get(id: string) { return this.http.get<AppUser>(`${this.url}/${encodeURIComponent(id)}`); }
  remove(id: string) { return this.http.delete<AppUser>(`${this.url}/${encodeURIComponent(id)}`); }
  removeServiceProviderIfUnused(id: string) {
    const api = environment.api;
    return forkJoin({
      user: this.get(id), companies: this.http.get<unknown>(`${api.accounts}/companies`),
      services: this.http.get<unknown>(`${api.services}/services`), bookings: this.http.get<unknown>(`${api.services}/bookings`),
      orders: this.http.get<unknown>(`${api.checkout}/orders`), rentals: this.http.get<unknown>(`${api.rentals}/rentals`),
    }).pipe(timeout(20000), switchMap((data) => {
      if (data.user.id !== id || data.user.role !== 'serviceProvider') return throwError(() => new Error('The service provider account could not be verified.'));
      for (const [records, field] of [[data.companies, 'ownerId'], [data.bookings, 'userId'], [data.orders, 'userId'], [data.rentals, 'userId']] as const) {
        if (!Array.isArray(records) || records.some((record) => !record || record[field] === null || record[field] === undefined ||
          !['string', 'number'].includes(typeof record[field]) || !String(record[field]).trim() || /invalid faker method/i.test(String(record[field])))) {
          return throwError(() => new Error('Related account data could not be verified. Deletion is blocked.'));
        }
        if (records.some((record) => String(record[field]) === id)) return throwError(() => new Error('This service provider has a company or transactions and cannot be deleted. Suspend the account instead.'));
      }
      if (!Array.isArray(data.services)) return throwError(() => new Error('Service data could not be verified. Deletion is blocked.'));
      if (data.services.some((record) => String(record?.['providerId'] ?? '') === id)) return throwError(() => new Error('This provider owns service listings and cannot be deleted.'));
      return this.remove(id);
    }));
  }
  create(user: Omit<AppUser, 'id'>) { return this.users.create(user); }
  update(id: string, changes: Partial<AppUser>) { return this.users.update(id, changes); }
}

@Injectable({ providedIn: 'root' })
export class AdminCompaniesApiService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.api.accounts}/companies`;
  list() { return this.http.get<Company[]>(this.url); }
  create(company: Omit<Company, 'id'>) { return this.http.post<Company>(this.url, company); }
  update(id: string, changes: Partial<Company>) { return this.http.put<Company>(`${this.url}/${encodeURIComponent(id)}`, changes); }
  remove(id: string) { return this.http.delete<Company>(`${this.url}/${encodeURIComponent(id)}`); }
  removeIfUnused(id: string) {
    const api = environment.api;
    return forkJoin({
      companies: this.list(), products: this.http.get<unknown>(`${api.marketplace}/products`),
      services: this.http.get<unknown>(`${api.services}/services`), orders: this.http.get<unknown>(`${api.checkout}/orders`),
      rentals: this.http.get<unknown>(`${api.rentals}/rentals`), bookings: this.http.get<unknown>(`${api.services}/bookings`),
    }).pipe(timeout(20000), switchMap((data) => {
      if (!Array.isArray(data.companies) || !data.companies.some((company) => company.id === id)) return throwError(() => new Error('The company could not be verified.'));
      for (const records of [data.products, data.services, data.orders, data.rentals, data.bookings]) {
        if (!Array.isArray(records) || records.some((record) => !record || !['string', 'number'].includes(typeof record.companyId) ||
          !String(record.companyId).trim() || /invalid faker method/i.test(String(record.companyId)))) {
          return throwError(() => new Error('Related company data could not be verified. Deletion is blocked.'));
        }
        if (records.some((record) => String(record.companyId) === id)) return throwError(() => new Error('This company has listings or transactions and cannot be deleted. Suspend it instead.'));
      }
      return this.remove(id);
    }));
  }
  setStatus(id: string, status: 'approved' | 'suspended') { return this.update(id, { status }); }
}
