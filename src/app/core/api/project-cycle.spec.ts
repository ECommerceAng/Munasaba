import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { accountSession } from '../auth/account-access.testing';
import { EventsService } from '../../features/events/data-access/events.service';
import { newEvent } from '../../features/events/data-access/event.model';
import { environment } from '../../../environments/environment';
import {
  supplierRevenue,
  SupplierSnapshot,
} from '../../features/seller/data-access/supplier-workspace.service';
import { bookingConflict } from '../../features/services/data-access/booking-availability';
import { ApiBooking } from '../../features/services/data-access/member-five-api.contract';
import { ServiceReviewsService } from '../../features/services/data-access/service-reviews.service';
import { MemberFiveApiService } from '../../features/services/data-access/member-five-api.service';
import { MemberFiveDataService } from '../../features/services/data-access/member-five-data.service';
import { of } from 'rxjs';

describe('Event collaboration and completion keep account permissions', () => {
  let session: ReturnType<typeof accountSession>;
  let http: HttpTestingController;
  let api: EventsService;
  const url = environment.api.eventPlanning + '/events/e1';
  const event = (status = 'accepted', role = 'planner') => ({
    ...newEvent('owner'),
    id: 'e1',
    endDate: '2099-01-01',
    teamMembers: [{ userId: '1', name: 'Current customer', role, status }],
  });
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
    api = TestBed.inject(EventsService);
  });
  afterEach(() => http.verify());
  async function request(target = url) {
    let r!: TestRequest;
    await vi.waitFor(() => (r = http.expectOne(target)));
    return r;
  }
  it('lets an accepted team member read only the event to which they were invited', async () => {
    const result = firstValueFrom(api.get('e1'));
    (await request()).flush(event());
    expect((await result).id).toBe('e1');
    const foreign = firstValueFrom(api.get('e1'));
    const denied = expect(foreign).rejects.toThrow('does not belong');
    (await request()).flush({
      ...event(),
      teamMembers: [{ userId: '11', status: 'accepted', role: 'planner' }],
    });
    await denied;
  });
  it('does not grant access before an invitation is accepted', async () => {
    const result = firstValueFrom(api.get('e1'));
    const denied = expect(result).rejects.toThrow('does not belong');
    (await request()).flush(event('invited'));
    await denied;
  });
  it('prevents a coordinator from changing the owner, team or event status', async () => {
    const result = firstValueFrom(api.update('e1', { status: 'completed', userId: '1' }));
    const denied = expect(result).rejects.toThrow('event role');
    (await request()).flush(event('accepted', 'coordinator'));
    await denied;
    http.expectNone((r) => r.method === 'PUT');
  });
  it('allows finance members to update a plan without acquiring ownership', async () => {
    const result = firstValueFrom(api.update('e1', { budgetPlan: { equipment: 100 } }));
    (await request()).flush(event('accepted', 'finance'));
    const put = await request();
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ budgetPlan: { equipment: 100 }, userId: 'owner' });
    put.flush({ ...event(), budgetPlan: { equipment: 100 } });
    await result;
  });
  it('blocks completing a future event even for its owner', async () => {
    const result = firstValueFrom(api.update('e1', { status: 'completed' }));
    const denied = expect(result).rejects.toThrow('end date');
    (await request()).flush({ ...event(), userId: '1' });
    await denied;
    http.expectNone((r) => r.method === 'PUT');
  });
  it('cannot accept another customer’s invitation', async () => {
    const result = api.acceptInvitation('e1');
    const denied = expect(result).rejects.toThrow('does not belong');
    (await request()).flush({
      ...event('invited'),
      teamMembers: [{ userId: '11', status: 'invited', role: 'planner' }],
    });
    await denied;
    http.expectNone((r) => r.method === 'PUT');
  });
  it('accepting an invitation cannot change the role chosen by the event owner', async () => {
    const result = api.acceptInvitation('e1');
    (await request()).flush(event('invited', 'finance'));
    const put = await request();
    expect(put.request.body.teamMembers).toEqual([
      { userId: '1', name: 'Current customer', role: 'finance', status: 'accepted' },
    ]);
    expect(put.request.body).not.toHaveProperty('userId');
    put.flush(event('accepted', 'finance'));
    await result;
  });
  it('does not allow a finance member to enter a negative budget plan', async () => {
    const result = firstValueFrom(api.update('e1', { budgetPlan: { equipment: -1 } }));
    const denied = expect(result).rejects.toThrow('non-negative');
    (await request()).flush(event('accepted', 'finance'));
    await denied;
    http.expectNone((r) => r.method === 'PUT');
  });
});

describe('Verified service experiences', () => {
  let http: HttpTestingController;
  let reviews: ServiceReviewsService;
  let bookingUser: string;
  beforeEach(() => {
    bookingUser = '1';
    const session = accountSession();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: session.auth },
        {
          provide: MemberFiveDataService,
          useValue: {
            getOffering: () => Promise.resolve({ id: 's1', companyId: 'c1', title: 'Photography' }),
          },
        },
        {
          provide: MemberFiveApiService,
          useValue: {
            listBookings: () => of([{ userId: bookingUser, serviceId: 's1', status: 'completed' }]),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    reviews = TestBed.inject(ServiceReviewsService);
  });
  afterEach(() => http.verify());
  it('rejects a review based on another customer’s completed booking', async () => {
    bookingUser = '11';
    const result = reviews.save('s1', 5, 'Great service');
    const denied = expect(result).rejects.toThrow('after your booking');
    await vi.waitFor(() =>
      http.expectOne((r) => r.method === 'GET' && r.url === environment.apiUrls.reviews).flush([]),
    );
    await denied;
    http.expectNone((r) => r.method === 'POST');
  });
  it('writes a service-target review linked to the actual booking customer', async () => {
    const result = reviews.save('s1', 5, 'Great service');
    await Promise.resolve();
    await vi.waitFor(() => http.expectOne((r) => r.method === 'GET').flush([]));
    let posted!: TestRequest;
    await vi.waitFor(() => (posted = http.expectOne((r) => r.method === 'POST')));
    expect(posted.request.body).toMatchObject({
      userId: '1',
      targetType: 'service',
      targetId: 's1',
      companyId: 'c1',
      rating: 5,
    });
    posted.flush({ ...posted.request.body, id: 'review' });
    expect((await result).id).toBe('review');
  });
});

describe('Reports and availability use operational facts', () => {
  it('counts paid transactions, excludes refunded requests and separates rental deposits', () => {
    const snapshot = {
      orders: [
        { payment: { status: 'paid' }, totalPrice: 100 },
        { payment: { status: 'pending' }, totalPrice: 400 },
        { payment: { status: 'refunded' }, totalPrice: 80 },
      ],
      rentals: [
        { payment: { status: 'paid', paidAmount: 70 }, totalPrice: 70, securityDeposit: 20 },
      ],
      bookings: [{ payment: { status: 'paid' }, totalPrice: 200 }],
    } as SupplierSnapshot;
    expect(supplierRevenue(snapshot)).toEqual({
      sales: 100,
      rentals: 50,
      bookings: 200,
      total: 350,
    });
  });
  it('does not allow an in-progress booking to be booked again', () => {
    const slot = {
      serviceId: 's1',
      bookingDate: '2099-01-01',
      startTime: '10:00',
      endTime: '12:00',
    };
    expect(
      bookingConflict([{ ...slot, id: 'b1', status: 'in-progress' } as ApiBooking], {
        ...slot,
        startTime: '11:00',
        endTime: '13:00',
      }),
    ).toBe(true);
  });
});
