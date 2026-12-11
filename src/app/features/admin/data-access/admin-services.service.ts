import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, switchMap, throwError, timeout } from 'rxjs';
import { environment } from '../../../../environments/environment';

export interface AdminServiceListing {
  id: string;
  companyId: string;
  categoryId: string;
  type: string;
  name: string;
  description: string;
  price: number;
  pricingType: string;
  capacity: number | null;
  minimumGuests: number | null;
  location: Record<string, unknown>;
  status: string;
  amenities: unknown;
  packages: unknown;
  supportedEventTypes: unknown;
  serviceDetails: unknown;
  bookingTerms: unknown;
  venueDimensions: unknown;
  equipmentIncluded: unknown;
  sustainabilityDetails: unknown;
}

export type ServiceListingChanges = Pick<AdminServiceListing,
  'name' | 'description' | 'price' | 'pricingType' | 'capacity' | 'minimumGuests' | 'status' | 'location'>;

export function hasBookingReference(records: unknown, serviceId: string): boolean {
  if (!Array.isArray(records)) throw new Error('Booking history could not be verified. Deletion is blocked.');
  let found = false;
  for (const booking of records) {
    const id = booking?.serviceId;
    if (!['string', 'number'].includes(typeof id) || String(id).trim() === '' || /invalid faker method/i.test(String(id))) {
      throw new Error('Booking service IDs are missing or invalid. Deletion is blocked until booking data is corrected.');
    }
    if (String(id) === serviceId) found = true;
  }
  return found;
}

@Injectable({ providedIn: 'root' })
export class AdminServicesService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.api.services}/services`;

  list(): Observable<AdminServiceListing[]> {
    return this.http.get<AdminServiceListing[]>(this.url).pipe(timeout(20000), map((records) => {
      if (!Array.isArray(records)) throw new Error('Invalid listings response');
      return records.filter((record) => ['service', 'venue'].includes(record.type));
    }));
  }

  update(id: string, changes: Partial<ServiceListingChanges>): Observable<AdminServiceListing> {
    return this.http.put<AdminServiceListing>(`${this.url}/${encodeURIComponent(id)}`, changes).pipe(timeout(20000));
  }

  removeIfUnused(id: string): Observable<AdminServiceListing> {
    const target = `${this.url}/${encodeURIComponent(id)}`;
    return forkJoin({
      listing: this.http.get<AdminServiceListing>(target),
      bookings: this.http.get<unknown>(`${environment.api.services}/bookings`),
    }).pipe(timeout(20000), switchMap(({ listing, bookings }) => {
      if (hasBookingReference(bookings, id)) {
        return throwError(() => new Error('This listing has customer bookings and cannot be deleted. Make it inactive instead.'));
      }
      if (String(listing.id) !== id || !['service', 'venue'].includes(listing.type)) {
        return throwError(() => new Error('Service or venue details could not be verified. Deletion is blocked.'));
      }
      return this.http.delete<AdminServiceListing>(target).pipe(timeout(20000));
    }));
  }
}
