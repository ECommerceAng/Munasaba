import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { UsersApiService } from '@core/api/users-api.service';
import { CompaniesApiService } from '@core/api/companies-api.service';
import { of } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { AdminCompaniesApiService, AdminUsersApiService } from './admin-accounts.service';

describe('Admin account dependency protection', () => {
  const api = environment.api;
  let http: HttpTestingController;
  let companyApi: { list: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    companyApi = { list: vi.fn(() => of([{ id: '1' }])), remove: vi.fn(() => of({ id: '1' })) };
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(),
      { provide: UsersApiService, useValue: {} }, { provide: CompaniesApiService, useValue: companyApi },
    ] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('blocks deletion of a provider who owns a company', () => {
    let message = '';
    TestBed.inject(AdminUsersApiService).removeServiceProviderIfUnused('2').subscribe({ error: (error) => message = error.message });
    http.expectOne(`${api.accounts}/users/2`).flush({ id: '2', role: 'serviceProvider' });
    http.expectOne(`${api.accounts}/companies`).flush([{ ownerId: '2' }]);
    http.expectOne(`${api.services}/services`).flush([]); http.expectOne(`${api.services}/bookings`).flush([]);
    http.expectOne(`${api.checkout}/orders`).flush([]); http.expectOne(`${api.rentals}/rentals`).flush([]);
    expect(message).toContain('cannot be deleted'); http.expectNone((request) => request.method === 'DELETE');
  });

  it('deletes an unused provider only after fresh dependency checks', () => {
    TestBed.inject(AdminUsersApiService).removeServiceProviderIfUnused('2').subscribe();
    http.expectOne(`${api.accounts}/users/2`).flush({ id: '2', role: 'serviceProvider' });
    http.expectOne(`${api.accounts}/companies`).flush([]); http.expectOne(`${api.services}/services`).flush([]);
    http.expectOne(`${api.services}/bookings`).flush([]); http.expectOne(`${api.checkout}/orders`).flush([]); http.expectOne(`${api.rentals}/rentals`).flush([]);
    const request = http.expectOne(`${api.accounts}/users/2`); expect(request.request.method).toBe('DELETE'); request.flush({ id: '2' });
  });

  it.each([true, false])('blocks deletion of referenced or unverifiable company data (%s)', (referenced) => {
    let blocked = false;
    TestBed.inject(AdminCompaniesApiService).removeIfUnused('1').subscribe({ error: () => blocked = true });
    http.expectOne(`${api.marketplace}/products`).flush(referenced ? [{ companyId: '1' }] : []);
    http.expectOne(`${api.services}/services`).flush([]); http.expectOne(`${api.checkout}/orders`).flush([]);
    http.expectOne(`${api.rentals}/rentals`).flush([]);
    http.expectOne(`${api.services}/bookings`).flush(referenced ? [] : [{ companyId: 'Invalid faker method - random.word' }]);
    expect(blocked).toBe(true); expect(companyApi.remove).not.toHaveBeenCalled();
  });
});
