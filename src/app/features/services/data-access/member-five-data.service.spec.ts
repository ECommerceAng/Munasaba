import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { MemberFiveApiService } from './member-five-api.service';
import { MemberFiveDataService } from './member-five-data.service';
import { ApiBooking, ApiService } from './member-five-api.contract';

describe('Booking lifecycle', () => {
  let identity: string;
  let booking: ApiBooking;
  let api: {
    getBooking: ReturnType<typeof vi.fn>;
    getUser: ReturnType<typeof vi.fn>;
    getCompany: ReturnType<typeof vi.fn>;
    getService: ReturnType<typeof vi.fn>;
    listAvailability: ReturnType<typeof vi.fn>;
    listBookings: ReturnType<typeof vi.fn>;
    updateBooking: ReturnType<typeof vi.fn>;
    createBooking: ReturnType<typeof vi.fn>;
  };
  let data: MemberFiveDataService;
  beforeEach(() => {
    identity = 'customer';
    booking = {
      bookingNumber: 'BKG-1',
      eventId: null,
      bookingType: 'catering',
      packageId: null,
      eventType: 'Wedding',
      guestsCount: 50,
      specialRequirements: '',
      createdAt: '2026-12-09',
      id: 'b1',
      userId: 'customer',
      companyId: 'c1',
      serviceId: 's1',
      bookingDate: '2099-12-20',
      startTime: '10:00',
      endTime: '12:00',
      status: 'confirmed',
      statusHistory: [],
      payment: { status: 'unpaid', isMock: true },
      location: { city: 'Amman' },
      packageSnapshot: {},
      totalPrice: 100,
    } as ApiBooking;
    const service = {
      id: 's1',
      companyId: 'c1',
      name: 'Catering',
      type: 'catering',
      status: 'active',
      price: 100,
      pricingType: 'fixed',
      packages: [],
      images: [],
      capacity: 100,
      minimumGuests: 1,
    } as unknown as ApiService;
    api = {
      getBooking: vi.fn(() => of(structuredClone(booking))),
      getUser: vi.fn(() => of({ id: 'customer', fullName: 'Cycle Customer' })),
      getCompany: vi.fn(() => of({ id: 'c1', ownerId: 'supplier', status: 'approved', businessType: 'serviceProvider' })),
      getService: vi.fn(() => of(service)),
      listAvailability: vi.fn(() => of([])),
      listBookings: vi.fn(() => of([booking])),
      updateBooking: vi.fn((_id: string, update: Partial<ApiBooking>) => {
        booking = { ...booking, ...update };
        return of(booking);
      }),
      createBooking: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthService,
          useValue: { profile: () => ({ id: identity }),
            requireAccount: (roles: string[]) => {const role = identity === 'supplier' ? 'serviceProvider' : 'customer'; if (!roles.includes(role)) throw new Error('Your role cannot access this section.'); return {id: identity, role};}, emailVerified: () => true },
        },
        { provide: MemberFiveApiService, useValue: api },
      ],
    });
    data = TestBed.inject(MemberFiveDataService);
  });
  it('rejects overlapping requests before creating a booking', async () => {
    booking.userId = 'another-customer';
    await expect(
      data.createBooking(
        {
          offeringId: 's1',
          eventDate: booking.bookingDate,
          startTime: '11:00',
          endTime: '13:00',
          guestsCount: 50,
          eventType: 'Wedding',
          location: { city: 'Amman' },
          specialRequirements: '',
        },
        'customer',
      ),
    ).rejects.toThrow('already reserved');
    expect(api.createBooking).not.toHaveBeenCalled();
  });
  it.each(['service', 'venue', 'catering', 'package'] as const)(
    'reflects a customer payment in the owning provider’s %s booking', async (kind) => {
      booking.bookingType = kind;
      api.getService.mockReturnValue(of({ id: 's1', companyId: 'c1', name: 'Test listing', type: kind, images: [], packages: [] } as unknown as ApiService));
      const paid = await data.payBooking('b1');
      expect(api.updateBooking).toHaveBeenCalledWith('b1', { payment: { status: 'paid', isMock: true } });
      expect(paid.paymentStatus).toBe('paid');
      identity = 'supplier';
      const providerBookings = await data.getSellerBookings('c1');
      expect(providerBookings[0]).toMatchObject({ id: 'b1', bookingType: kind, customerName: 'Cycle Customer', paymentStatus: 'paid', payment: { status: 'paid', isMock: true } });
      identity = 'customer';
      await data.payBooking('b1');
      expect(api.updateBooking).toHaveBeenCalledTimes(1);
    },
  );
  it('refunds a paid booking when its customer cancels before it starts', async () => {
    await data.payBooking('b1');
    expect(booking.payment.status).toBe('paid');
    await data.updateBookingStatus('b1', { status: 'cancelled' }, 'customer');
    expect(booking.status).toBe('cancelled');
    expect(booking.payment.status).toBe('refunded');
  });
  it('blocks another account and blocks completing an unpaid or future booking', async () => {
    identity = 'outsider';
    await expect(data.payBooking('b1')).rejects.toThrow('does not belong');
    await expect(
      data.updateBookingStatus('b1', { status: 'cancelled' }, 'outsider'),
    ).rejects.toThrow('cannot update');
    identity = 'supplier';
    await expect(
      data.updateBookingStatus('b1', { status: 'completed' }, 'supplier'),
    ).rejects.toThrow('payment');
    booking.payment.status = 'paid';
    await expect(
      data.updateBookingStatus('b1', { status: 'completed' }, 'supplier'),
    ).rejects.toThrow('before its end');
  });
});
