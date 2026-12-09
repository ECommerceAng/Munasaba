import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, catchError, map, of, throwError } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { EventItem, OrderSummary, ProductSummary, RentalSummary } from './event.model';

@Injectable({ providedIn: 'root' })
export class EventsService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.api.eventPlanning}/events`;

  /** MockAPI answers a filter with no matches with 404 instead of []. */
  private list<T>(url: string, params: Record<string, string>): Observable<T[]> {
    return this.http
      .get<T[]>(url, { params })
      .pipe(
        catchError((err: HttpErrorResponse) =>
          err.status === 404 ? of([]) : throwError(() => err),
        ),
      );
  }

  /** MockAPI filters match substrings (userId=1 also returns 10, 11), so filter exactly here. */
  private byField<T>(url: string, field: keyof T & string, value: string): Observable<T[]> {
    return this.list<T>(url, { [field]: value }).pipe(
      map((list) => list.filter((x) => x[field] === value)),
    );
  }

  listByUser(userId: string): Observable<EventItem[]> {
    return this.byField<EventItem>(this.url, 'userId', userId);
  }

  get(id: string): Observable<EventItem> {
    return this.http.get<EventItem>(`${this.url}/${id}`);
  }

  create(event: Omit<EventItem, 'id'>): Observable<EventItem> {
    return this.http.post<EventItem>(this.url, event);
  }

  /** MockAPI PUT merges: send only the fields that changed. */
  update(id: string, changes: Partial<EventItem>): Observable<EventItem> {
    return this.http.put<EventItem>(`${this.url}/${id}`, changes);
  }

  remove(id: string): Observable<EventItem> {
    return this.http.delete<EventItem>(`${this.url}/${id}`);
  }

  // Read-only lookups in other members' APIs.

  /** Products whose name contains the text (case-insensitive). */
  searchProducts(text: string): Observable<ProductSummary[]> {
    return this.list<ProductSummary>(`${environment.api.marketplace}/products`, { name: text });
  }

  getProduct(id: string): Observable<ProductSummary> {
    return this.http.get<ProductSummary>(`${environment.api.marketplace}/products/${id}`);
  }

  ordersFor(eventId: string): Observable<OrderSummary[]> {
    return this.byField<OrderSummary>(`${environment.api.checkout}/orders`, 'eventId', eventId);
  }

  rentalsFor(eventId: string): Observable<RentalSummary[]> {
    return this.byField<RentalSummary>(`${environment.api.rentals}/rentals`, 'eventId', eventId);
  }
}
