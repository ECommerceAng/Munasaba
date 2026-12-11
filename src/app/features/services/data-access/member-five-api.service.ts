import { newestFirst } from '@core/models/newest-first';
import type { AvailabilityBlock } from '../../rentals/data-access/rental-api.models';
import { HttpClient, HttpParams, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, catchError, of, throwError } from 'rxjs';
import { environment } from '../../../../environments/environment';
import {
  ApiBooking,
  ApiService,
  ApiServiceStatus,
  ApiServiceType,
  CreateApiBooking,
  CreateApiService,
  UpdateApiBooking,
  UpdateApiService,
} from './member-five-api.contract';
import { TeamCategory, TeamCompany, TeamEvent, TeamUser } from './team-api.model';

/** HTTP client for the two resources owned by Member 5. No local/demo fallback is used. */
@Injectable({ providedIn: 'root' })
export class MemberFiveApiService {
  private readonly http = inject(HttpClient);

  listServices(filters: { type?: ApiServiceType; status?: ApiServiceStatus; companyId?: string; categoryId?: string } = {}): Observable<ApiService[]> {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(filters)) if (value) params = params.set(key, value);
    return this.http.get<ApiService[]>(`${this.baseUrl}/services`, { params }).pipe(map(newestFirst));
  }

  getService(id: string): Observable<ApiService> {
    // MockAPI/CDN may answer a conditional GET with 304 and no JSON body. Angular's
    // HttpClient cannot use that empty response as an ApiService, so bypass browser
    // revalidation for this one-record lookup.
    return this.http.get<ApiService>(`${this.baseUrl}/services/${encodeURIComponent(id)}`, {
      params: { _ts: Date.now().toString() },
    });
  }

  createService(input: CreateApiService): Observable<ApiService> {
    return this.http.post<ApiService>(`${this.baseUrl}/services`, input);
  }

  updateService(id: string, input: UpdateApiService): Observable<ApiService> {
    return this.http.put<ApiService>(`${this.baseUrl}/services/${encodeURIComponent(id)}`, input);
  }

  deleteService(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/services/${encodeURIComponent(id)}`);
  }

  listBookings(filters: { userId?: string; companyId?: string } = {}): Observable<ApiBooking[]> {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(filters)) if (value) params = params.set(key, value);
    return this.http.get<ApiBooking[]>(`${this.baseUrl}/bookings`, { params }).pipe(
      map(items => newestFirst(items.filter(i => (!filters.userId || i.userId === filters.userId) && (!filters.companyId || i.companyId === filters.companyId)))),
      catchError((error: HttpErrorResponse) => error.status === 404 ? of([]) : throwError(() => error)));
  }

  listAvailability() { return this.http.get<AvailabilityBlock[]>(environment.apiUrls.availability); }

  getBooking(id: string): Observable<ApiBooking> {
    return this.http.get<ApiBooking>(`${this.baseUrl}/bookings/${encodeURIComponent(id)}`);
  }

  createBooking(input: CreateApiBooking): Observable<ApiBooking> {
    return this.http.post<ApiBooking>(`${this.baseUrl}/bookings`, input);
  }

  updateBooking(id: string, input: UpdateApiBooking): Observable<ApiBooking> {
    return this.http.put<ApiBooking>(`${this.baseUrl}/bookings/${encodeURIComponent(id)}`, input);
  }

  deleteBooking(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/bookings/${encodeURIComponent(id)}`);
  }

  findUsersByFirebaseUid(firebaseUid: string): Observable<TeamUser[]> {
    return this.http.get<TeamUser[]>(`${this.memberOneUrl}/users`, { params: { firebaseUid } });
  }

  listCompaniesByOwner(userId: string): Observable<TeamCompany[]> {
    return this.http.get<TeamCompany[]>(`${this.memberOneUrl}/companies`, { params: { ownerId: userId } });
  }

  getCompany(id: string): Observable<TeamCompany> {
    return this.http.get<TeamCompany>(`${this.memberOneUrl}/companies/${encodeURIComponent(id)}`);
  }

  getUser(id: string): Observable<TeamUser> {
    return this.http.get<TeamUser>(`${this.memberOneUrl}/users/${encodeURIComponent(id)}`);
  }

  listActiveCategories(type?: TeamCategory['type']): Observable<TeamCategory[]> {
    let params = new HttpParams().set('isActive', 'true').set('sortBy', 'sortOrder').set('order', 'asc');
    if (type) params = params.set('type', type);
    return this.http.get<TeamCategory[]>(`${this.memberSevenUrl}/categories`, { params });
  }

  listEventsByUser(userId: string): Observable<TeamEvent[]> {
    return this.http.get<TeamEvent[]>(`${this.memberSixUrl}/events`, { params: { userId } }).pipe(
      map(events => events.filter(e => e.userId === userId && e.status !== 'cancelled')),
      catchError((error: HttpErrorResponse) => error.status === 404 ? of([]) : throwError(() => error)));
  }

  private get baseUrl(): string {
    const url = environment.api.services.trim().replace(/\/$/, '');
    if (!url) throw new Error('MockAPI is not configured. The Member 5 project base URL is required before using services and bookings.');
    return url;
  }

  private get memberOneUrl(): string { return environment.api.accounts.replace(/\/$/, ''); }
  private get memberSixUrl(): string { return environment.api.eventPlanning.replace(/\/$/, ''); }
  private get memberSevenUrl(): string { return environment.api.admin.replace(/\/$/, ''); }
}
