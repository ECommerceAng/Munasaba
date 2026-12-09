import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AdminDashboardService, DashboardData } from './admin-dashboard.service';
import { environment } from '../../../../environments/environment';

describe('AdminDashboardService', () => {
  let service: AdminDashboardService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AdminDashboardService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('retains available statistics when one source fails and never requests bookings', () => {
    let result: DashboardData | undefined;
    service.load().subscribe((data) => result = data);
    http.expectNone((request) => request.url.includes('/bookings'));
    http.expectOne(`${environment.api.accounts}/users`).flush([{ id: '1' }]);
    http.expectOne(`${environment.api.accounts}/companies`).flush([], { status: 500, statusText: 'Error' });
    http.expectOne(`${environment.api.marketplace}/products`).flush([]);
    http.expectOne(`${environment.api.services}/services`).flush([{ id: '2', type: 'venue' }]);
    http.expectOne(`${environment.api.checkout}/orders`).flush([]);
    http.expectOne(`${environment.api.rentals}/rentals`).flush([]);
    expect(result?.companies.failed).toBe(true);
    expect(result?.users.data.length).toBe(1);
    expect(result?.services.data[0].type).toBe('venue');
    expect(result?.orders.failed).toBe(false);
    expect(result?.orders.data).toEqual([]);
  });
});
