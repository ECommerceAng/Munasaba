import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { catchError, forkJoin, map, of, timeout } from 'rxjs';
import { environment } from '../../../../environments/environment';

export type ReportRecord = Record<string, unknown>;
export interface ReportSource { data: ReportRecord[]; failed: boolean; }
export interface ReportSection { title: string; description: string; columns: string[]; rows: string[][]; notes: string[]; }
export type ReportData = Record<'users' | 'companies' | 'products' | 'services' | 'orders' | 'rentals', ReportSource> & { bookings?: ReportSource };
export function reportText(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : 'Unknown';
}
export function reportAmount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}
export function inReportPeriod(record: ReportRecord, from: string, to: string): boolean {
  if (!from && !to) return true;
  const date = new Date(reportText(record['createdAt']));
  if (!Number.isFinite(date.getTime())) return false;
  return (!from || date >= new Date(`${from}T00:00:00`)) && (!to || date <= new Date(`${to}T23:59:59.999`));
}

/** Read-only reporting: no account or transaction mutation. */
@Injectable({ providedIn: 'root' })
export class AdminReportsService {
  private readonly http = inject(HttpClient);
  load() {
    const api = environment.api;
    const urls = { users: `${api.accounts}/users`, companies: `${api.accounts}/companies`, products: `${api.marketplace}/products`, services: `${api.services}/services`, orders: `${api.checkout}/orders`, rentals: `${api.rentals}/rentals` };
    const source = (url: string) => this.http.get<unknown>(url).pipe(timeout(20000), map(value => {
      if (!Array.isArray(value) || value.some(row => !row || typeof row !== 'object' || Array.isArray(row))) throw new Error('Invalid report data');
      return { data: value as ReportRecord[], failed: false };
    }), catchError(() => of({ data: [], failed: true })));
    return forkJoin({ users: source(urls.users), companies: source(urls.companies), products: source(urls.products), services: source(urls.services), orders: source(urls.orders), rentals: source(urls.rentals), bookings: source(`${api.services}/bookings`) });
  }
}
