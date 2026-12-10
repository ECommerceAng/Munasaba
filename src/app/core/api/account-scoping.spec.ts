import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { accountSession } from '../auth/account-access.testing';
import { environment } from '../../../environments/environment';
import { OrdersApiService } from './orders-api.service';
import { RfqsApiService } from './rfqs-api.service';
import { RentalService } from '../../features/rentals/data-access/rental.service';
import { EventsService } from '../../features/events/data-access/events.service';
import { MemberFiveDataService } from '../../features/services/data-access/member-five-data.service';

describe('Private data belongs to the current account and company', () => {
  let session: ReturnType<typeof accountSession>;
  let http: HttpTestingController;
  beforeEach(() => {
    session = accountSession();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: session.auth },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  async function request(url: string) {
    let result!: TestRequest;
    await vi.waitFor(() => {
      result = http.expectOne(url);
    });
    return result;
  }
  function role(role: 'equipmentOwner' | 'serviceProvider') {
    session.user.update((u) => ({ ...u!, role }));
  }

  it('queries orders by the current user and excludes substring matches for user 11', async () => {
    const result = TestBed.inject(OrdersApiService).mine();
    (await request(`${environment.apiUrls.orders}?userId=1`)).flush([
      { id: 'own', userId: '1', createdAt: '2026-12-09' },
      { id: 'other', userId: '11', createdAt: '2026-12-09' },
    ]);
    expect((await result).map((o) => o.id)).toEqual(['own']);
  });
  it('queries supplier orders only for the company owned by the signed-in equipment owner', async () => {
    role('equipmentOwner');
    const result = TestBed.inject(OrdersApiService).mine(true);
    (await request(`${environment.api.accounts}/companies?ownerId=1`)).flush([
      { id: 'c1', ownerId: '1', status: 'approved' },
    ]);
    (await request(`${environment.apiUrls.orders}?companyId=c1`)).flush([
      { id: 'own', companyId: 'c1', createdAt: '2026-12-09' },
      { id: 'other', companyId: 'c11', createdAt: '2026-12-09' },
    ]);
    expect((await result).map((o) => o.id)).toEqual(['own']);
  });
  it('does not let a service provider read equipment orders or customer transactions', async () => {
    role('serviceProvider');
    const api = TestBed.inject(OrdersApiService);
    await expect(api.mine(true)).rejects.toThrow('role');
    await expect(api.mine(false)).rejects.toThrow('role');
    http.expectNone(environment.apiUrls.orders);
  });
  it('queries quotations by owner and never returns another user’s quote', async () => {
    const result = TestBed.inject(RfqsApiService).mine(false);
    (await request(`${environment.apiUrls.rfqs}?userId=1`)).flush([
      { id: 'own', userId: '1', productId: 'p1' },
      { id: 'other', userId: '11', productId: 'p1' },
    ]);
    expect((await result).map((q) => q.id)).toEqual(['own']);
  });
  it('rejects an attempt to list another customer’s rentals before making HTTP requests', async () => {
    const api = TestBed.inject(RentalService);
    await expect(firstValueFrom(api.listRentals({ userId: '2' }))).rejects.toThrow('do not belong');
    http.expectNone(environment.apiUrls.rentals);
  });
  it('uses the current user when rental filters are omitted', async () => {
    const result = firstValueFrom(TestBed.inject(RentalService).listRentals());
    (await request(`${environment.apiUrls.rentals}?userId=1`)).flush([
      { id: 'own', userId: '1' },
      { id: 'other', userId: '11' },
    ]);
    expect((await result).map((r) => r.id)).toEqual(['own']);
  });
  it('does not return a rental details record that belongs to another customer', async () => {
    const result = firstValueFrom(TestBed.inject(RentalService).getRental('r2'));
    const denied = expect(result).rejects.toThrow('does not belong');
    (await request(`${environment.apiUrls.rentals}/r2`)).flush({
      id: 'r2',
      userId: '2',
      companyId: 'c2',
    });
    await denied;
  });
  it('blocks listing events and bookings for a supplied user ID other than the current one', async () => {
    await expect(firstValueFrom(TestBed.inject(EventsService).listByUser('2'))).rejects.toThrow(
      'do not belong',
    );
    await expect(TestBed.inject(MemberFiveDataService).getMyBookings('2')).rejects.toThrow(
      'do not belong',
    );
    http.expectNone(`${environment.api.eventPlanning}/events?userId=2`);
    http.expectNone(`${environment.api.services}/bookings?userId=2`);
  });
  it('does not show or update another account’s event through its URL', async () => {
    const result = firstValueFrom(TestBed.inject(EventsService).update('e2', { name: 'Attempt' }));
    const denied = expect(result).rejects.toThrow('does not belong');
    (await request(`${environment.api.eventPlanning}/events/e2`)).flush({ id: 'e2', userId: '2' });
    await denied;
    http.expectNone((req) => req.method === 'PUT');
  });
  it('requires an owned service company before loading its bookings', async () => {
    role('serviceProvider');
    const result = TestBed.inject(MemberFiveDataService).getSellerBookings('c2');
    const denied = expect(result).rejects.toThrow('does not belong');
    (await request(`${environment.api.accounts}/companies/c2`)).flush({
      id: 'c2',
      ownerId: '2',
      status: 'approved',
      businessType: 'serviceProvider',
    });
    await denied;
    http.expectNone(`${environment.api.services}/bookings?companyId=c2`);
  });
});
