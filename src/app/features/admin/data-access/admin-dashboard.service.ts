import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { AdminUsersApiService as UsersApiService } from './admin-accounts.service';
import { AdminCompaniesApiService as CompaniesApiService } from './admin-accounts.service';
import { AppUser, Company } from '@core/models/user.model';
import { Observable, catchError, forkJoin, map, of, timeout } from 'rxjs';
import { environment } from '../../../../environments/environment';

export interface DashboardRecord {
  id: string;
  name?: string;
  status?: string;
  type?: string;
  orderNumber?: string;
  orderStatus?: string;
  rentalStatus?: string;
  totalPrice?: number;
  createdAt?: string;
}

export interface DashboardSource<T> {
  data: T[];
  failed: boolean;
}

export interface DashboardData {
  users: DashboardSource<AppUser>;
  companies: DashboardSource<Company>;
  products: DashboardSource<DashboardRecord>;
  services: DashboardSource<DashboardRecord>;
  orders: DashboardSource<DashboardRecord>;
  rentals: DashboardSource<DashboardRecord>;
}

@Injectable({ providedIn: 'root' })
export class AdminDashboardService {
  private readonly http = inject(HttpClient);
  private readonly users = inject(UsersApiService);
  private readonly companies = inject(CompaniesApiService);

  private source<T>(request: Observable<T[]>): Observable<DashboardSource<T>> {
    return request.pipe(
      timeout(20000),
      map((data) => {
        if (!Array.isArray(data)) throw new Error('Invalid list response');
        return { data, failed: false };
      }),
      catchError(() => of({ data: [], failed: true })),
    );
  }

  load(): Observable<DashboardData> {
    const api = environment.api;
    return forkJoin({
      users: this.source(this.users.list()),
      companies: this.source(this.companies.list()),
      products: this.source(this.http.get<DashboardRecord[]>(`${api.marketplace}/products`)),
      services: this.source(this.http.get<DashboardRecord[]>(`${api.services}/services`)),
      orders: this.source(this.http.get<DashboardRecord[]>(`${api.checkout}/orders`)),
      rentals: this.source(this.http.get<DashboardRecord[]>(`${api.rentals}/rentals`)),
    });
  }
}
