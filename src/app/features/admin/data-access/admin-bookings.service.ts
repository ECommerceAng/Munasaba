import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, timeout } from 'rxjs';
import { environment } from '../../../../environments/environment';

export interface MonitorBooking {
  id: string;
  number: string;
  type: string;
  listingName: string;
  status: string;
  paymentStatus: string;
  invalidData: boolean;
  record: Record<string, unknown>;
}
export interface BookingMonitorData {
  bookings: MonitorBooking[];
  bookingsFailed: boolean;
  listingsFailed: boolean;
}

function readable(value: unknown): string {
  return typeof value === 'string' && value.trim() && !/invalid faker method/i.test(value) ? value : 'unknown';
}

/** Admin monitoring only. No booking workflow mutations are exposed. */
@Injectable({ providedIn: 'root' })
export class AdminBookingsService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.api.services}/bookings`;
  private listings = new Map<string, Record<string, unknown>>();

  private source(url: string) {
    return this.http.get<unknown>(url).pipe(timeout(20000), map((records) => {
      if (!Array.isArray(records) || records.some((item) => !item || typeof item !== 'object' || Array.isArray(item) ||
        !['string', 'number'].includes(typeof item.id) || !String(item.id).trim())) throw new Error('Invalid records');
      return { data: records as Record<string, unknown>[], failed: false };
    }), catchError(() => of({ data: [] as Record<string, unknown>[], failed: true })));
  }
  private normalize(record: Record<string, unknown>): MonitorBooking {
    const listing = this.listings.get(String(record['serviceId']));
    const type = readable(listing?.['type'] ?? record['bookingType']);
    const payment = record['payment'];
    const status = readable(record['status']);
    return { id: String(record['id']), number: readable(record['bookingNumber']),
      type: ['service', 'venue', 'catering'].includes(type) ? type : 'unknown',
      listingName: readable(listing?.['name']), status,
      paymentStatus: payment && typeof payment === 'object' ? readable((payment as Record<string, unknown>)['status']) : 'unknown',
      invalidData: !listing || status === 'unknown' || Object.values(record).some((value) => typeof value === 'string' && /invalid faker method/i.test(value)),
      record,
    };
  }
  load(): Observable<BookingMonitorData> {
    return forkJoin({ bookings: this.source(this.url), listings: this.source(`${environment.api.services}/services`) }).pipe(map(({ bookings, listings }) => {
      this.listings = new Map(listings.data.map((listing) => [String(listing['id']), listing]));
      return { bookings: bookings.data.map((booking) => this.normalize(booking)), bookingsFailed: bookings.failed, listingsFailed: listings.failed };
    }));
  }
  get(id: string): Observable<MonitorBooking> {
    return this.http.get<Record<string, unknown>>(`${this.url}/${encodeURIComponent(id)}`).pipe(timeout(20000), map((record) => {
      if (!record || String(record['id']) !== id) throw new Error('Unexpected booking');
      return this.normalize(record);
    }));
  }
}
