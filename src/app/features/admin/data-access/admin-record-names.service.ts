import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, timeout } from 'rxjs';
import { readableName, recordName } from '@core/models/display-name';
import { AdminCompaniesApiService, AdminUsersApiService } from './admin-accounts.service';
import { AdminProductsService } from './admin-products.service';

export interface AdminNameDirectory {
  customers: Record<string, string>;
  companies: Record<string, string>;
  products: Record<string, string>;
}
export const emptyAdminNames = (): AdminNameDirectory => ({ customers: {}, companies: {}, products: {} });

/** Resolve display labels in bulk; identifiers stay on the original operational records. */
@Injectable({ providedIn: 'root' })
export class AdminRecordNamesService {
  private readonly users = inject(AdminUsersApiService);
  private readonly companies = inject(AdminCompaniesApiService);
  private readonly products = inject(AdminProductsService);

  private directory<T>(source: Observable<T[]>, label: keyof T): Observable<Record<string, string>> {
    return source.pipe(timeout(20000), map(rows => {
      if (!Array.isArray(rows)) return {};
      return Object.fromEntries(rows.flatMap(row => {
        if (!row || typeof row !== 'object') return [];
        const id = String((row as Record<string, unknown>)['id'] ?? '');
        const name = this.name(row[label]);
        return id && name && id !== name ? [[id, name]] : [];
      }));
    }), catchError(() => of({})));
  }

  load(includeProducts = false): Observable<AdminNameDirectory> {
    return forkJoin({
      customers: this.directory(this.users.list(), 'fullName'),
      companies: this.directory(this.companies.list(), 'name'),
      products: includeProducts ? this.directory(this.products.list(), 'name') : of({}),
    });
  }

  name(value: unknown): string {
    const name = readableName(value);
    return /^(unknown|unavailable|not provided)$/i.test(name) || /invalid faker method/i.test(name) ? '' : name;
  }

  customer(record: Record<string, unknown>, names: AdminNameDirectory): string {
    return this.name(names.customers[String(record['userId'] ?? record['customerId'] ?? '')]) ||
      this.name(record['customerName']) || this.name(record['userName']) || 'Customer unavailable';
  }

  company(record: Record<string, unknown>, names: AdminNameDirectory): string {
    return this.name(names.companies[String(record['companyId'] ?? '')]) ||
      this.name(record['companyName']) || this.name(record['company']) ||
      this.name(this.object(record['company'])['name']) || 'Company unavailable';
  }

  title(record: Record<string, unknown>, names: AdminNameDirectory, fallback: string): string {
    const items = Array.isArray(record['items']) ? record['items'] : [];
    return recordName({ ...record, items: items.map(item => {
      const row = this.object(item);
      return { productName: this.name(row['productName']) || this.name(row['name']) ||
        this.name(names.products[String(row['productId'] ?? '')]) };
    }) }, fallback);
  }

  private object(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  }
}
