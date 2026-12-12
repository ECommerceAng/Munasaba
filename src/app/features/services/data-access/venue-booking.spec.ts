import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from '@core/auth/auth.service';
import { accountSession } from '@core/auth/account-access.testing';
import { OfferingWorkspacePage } from '@shared/components/offering-workspace/offering-workspace-page';
import { MemberFiveDataService } from './member-five-data.service';
import { ServiceReviewsService } from './service-reviews.service';
import { ServiceWishlistService } from './service-wishlist.service';
import { Offering } from './offering.model';
import { Booking } from './booking.model';

describe('Venue booking submission feedback', () => {
  const venue = {
    id: '38', kind: 'venue', title: 'Cycle Test Venue', category: 'Venue', categoryId: '11',
    companyId: '6', companyName: 'Cycle Services Demo', city: 'Amman', area: 'Test venue area',
    capacity: 100, priceFrom: 250, priceUnit: 'event', images: [], amenities: [],
    packages: [{ id: 'basic', name: 'Basic', price: 250, priceUnit: 'event' }],
    supportedEventTypes: ['Graduation'],
  } as unknown as Offering;
  const saved = {
    id: '58', serviceId: '38', bookingType: 'venue', userId: '25', companyId: '6',
    companyName: venue.companyName, status: 'pending', totalPrice: 250,
  } as Booking;
  let createBooking: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    createBooking = vi.fn(async () => saved);
    const session = accountSession('customer', '25');
    TestBed.configureTestingModule({
      imports: [OfferingWorkspacePage],
      providers: [
        provideRouter([{ path: 'venues/:id/book', component: OfferingWorkspacePage, data: { kind: 'venue', view: 'booking' } }]),
        { provide: AuthService, useValue: session.auth },
        { provide: MemberFiveDataService, useValue: {
          getOffering: async () => venue,
          getActiveCategories: async () => [],
          getSignedInUser: async () => ({ user: { id: '25' }, serviceCompany: null }),
          getUserEvents: async () => [], createBooking,
          getUnavailableBookingDates: async () => [],
        } },
        { provide: ServiceReviewsService, useValue: {} },
        { provide: ServiceWishlistService, useValue: { ids: () => [] } },
      ],
    });
  });

  async function open() {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/venues/38/book', OfferingWorkspacePage);
    await vi.waitFor(() => expect(page.offering?.id).toBe('38'));
    await vi.waitFor(() => expect(page.profileUserId).toBe('25'));
    await harness.fixture.whenStable();
    return { harness, page };
  }
  function fill(page: OfferingWorkspacePage) {
    page.bookingForm.patchValue({ eventType: 'Graduation', eventDate: '2099-12-11', startTime: '10:00', endTime: '12:00', guestsCount: 20 });
  }
  function submit(harness: RouterTestingHarness) {
    harness.routeNativeElement!.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }

  it('does not claim to await confirmation just because a date was selected', async () => {
    const { harness, page } = await open();
    page.bookingForm.controls.eventDate.setValue('2099-12-11');
    harness.detectChanges();
    expect(harness.routeNativeElement!.textContent).not.toContain('venue confirmation pending');
    submit(harness);
    await harness.fixture.whenStable();
    expect(createBooking).not.toHaveBeenCalled();
    expect(harness.routeNativeElement!.querySelector('[role="alert"]')?.textContent).toContain('has not been sent');
    expect(harness.routeNativeElement!.querySelector('.success-card')).toBeNull();
  });

  it('prefills the venue address and shows success only after the save completes', async () => {
    let resolve!: (booking: Booking) => void;
    createBooking.mockImplementation(() => new Promise<Booking>((done) => resolve = done));
    const { harness, page } = await open();
    expect(page.bookingForm.controls.location.value).toBe('Test venue area, Amman');
    fill(page);
    submit(harness);
    await harness.fixture.whenStable();
    expect(createBooking).toHaveBeenCalledWith(expect.objectContaining({ offeringId: '38', expectedTotal: 250, eventDate: '2099-12-11', guestsCount: 20 }), '25');
    expect(harness.routeNativeElement!.querySelector('.success-card')).toBeNull();
    expect(harness.routeNativeElement!.querySelector<HTMLButtonElement>('[type="submit"]')!.disabled).toBe(true);
    resolve(saved);
    await vi.waitFor(() => expect(page.bookingSuccess?.id).toBe('58'));
    await harness.fixture.whenStable();
    const success = harness.routeNativeElement!.querySelector('.success-card')?.textContent;
    expect(success).toContain(venue.title);
    expect(success).not.toContain('Request number 58');
    expect(success).toContain('Cycle Services Demo');
    expect(success).toContain('pending provider confirmation');
  });

  it('sends the same venue extras total that is shown in the summary', async () => {
    const { harness, page } = await open();
    fill(page);
    page.bookingForm.controls.venueLedScreens.setValue(true);
    submit(harness);
    await vi.waitFor(() => expect(createBooking).toHaveBeenCalled());
    expect(createBooking.mock.calls[0][0]).toMatchObject({ expectedTotal: 500, additionalPrice: 250 });
  });

  it('keeps a persistent error and no success receipt when saving fails', async () => {
    createBooking.mockRejectedValue(new Error('Bookings API unavailable'));
    const { harness, page } = await open();
    fill(page);
    submit(harness);
    await vi.waitFor(() => expect(page.bookingError()).toBe('Bookings API unavailable'));
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement!.querySelector('[role="alert"]')?.textContent).toContain('Bookings API unavailable');
    expect(harness.routeNativeElement!.querySelector('.success-card')).toBeNull();
  });
});
