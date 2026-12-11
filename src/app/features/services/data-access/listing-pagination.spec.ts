import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from '@core/auth/auth.service';
import { OfferingWorkspacePage } from '@shared/components/offering-workspace/offering-workspace-page';
import { MemberFiveDataService } from './member-five-data.service';
import { ServiceReviewsService } from './service-reviews.service';
import { ServiceWishlistService } from './service-wishlist.service';
import { Offering, OfferingKind } from './offering.model';
import { TeamEvent } from './team-api.model';

describe('Marketplace listing pagination', () => {
  const originalScroll = Element.prototype.scrollIntoView;
  beforeEach(() => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    Element.prototype.scrollIntoView = originalScroll;
  });
  it.each(['venue', 'catering', 'service'] as OfferingKind[])('changes the visible %s results with Next, numbered pages, and Previous', async (kind) => {
    const offerings = Array.from({ length: 13 }, (_, i) => ({
      id: String(i + 1), kind, title: `Test ${kind} ${i + 1}`, subtitle: '',
      description: '', category: 'Test category', categoryId: '1', companyId: '6',
      companyName: 'Test provider', city: 'Amman', governorate: 'Amman', area: '',
      priceFrom: 100, priceUnit: 'event', capacity: 100, minimumGuests: 1,
      rating: 0, reviewCount: 0, amenities: [], images: [], packages: [],
      featured: false, active: true,
    } as Offering));
    TestBed.configureTestingModule({
      imports: [OfferingWorkspacePage],
      providers: [
        provideRouter([{ path: 'listings', component: OfferingWorkspacePage, data: { kind, view: 'listing' } }]),
        { provide: AuthService, useValue: {
          ready: Promise.resolve(), firebaseUser: () => null, profile: () => null,
          isLoggedIn: () => false, canUseCustomerFeatures: () => false,
        } },
        { provide: MemberFiveDataService, useValue: {
          getMarketplaceOfferings: async () => ({ offerings, invalidRecords: 0 }),
          getActiveCategories: async () => [],
        } },
        { provide: ServiceReviewsService, useValue: {} },
        { provide: ServiceWishlistService, useValue: { ids: () => [] } },
      ],
    });
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/listings', OfferingWorkspacePage);
    await vi.waitFor(() => expect(page.offerings().length).toBe(13));
    await harness.fixture.whenStable();
    const root = harness.routeNativeElement!;
    const titles = () => [...root.querySelectorAll('.service-listing-card h3')].map((e) => e.textContent?.trim());
    const button = (label: string) => [...root.querySelectorAll<HTMLButtonElement>('.service-pagination button')].find((b) => b.textContent?.trim() === label)!;
    expect(titles()).toHaveLength(6);
    expect(titles()[0]).toBe(`Test ${kind} 1`);
    expect(button('← Previous').disabled).toBe(true);
    button('Next →').click();
    await harness.fixture.whenStable();
    expect(titles()[0]).toBe(`Test ${kind} 7`);
    button('3').click();
    await harness.fixture.whenStable();
    expect(titles()).toEqual([`Test ${kind} 13`]);
    expect(button('Next →').disabled).toBe(true);
    button('← Previous').click();
    await harness.fixture.whenStable();
    expect(titles()[0]).toBe(`Test ${kind} 7`);
  });

  it('prefills booking details from the selected saved event', async () => {
    const event: TeamEvent = {
      id: 'event-1', userId: 'customer-1', name: 'Wedding QA', eventType: 'graduation',
      startDate: '2026-12-20', endDate: '2026-12-20', location: { city: 'Amman', address: 'Abdoun' },
      guestsCount: 80, status: 'planning',
    };
    TestBed.configureTestingModule({
      imports: [OfferingWorkspacePage],
      providers: [
        provideRouter([{ path: 'listings', component: OfferingWorkspacePage, data: { kind: 'service', view: 'listing' } }]),
        { provide: AuthService, useValue: {
          ready: Promise.resolve(), firebaseUser: () => null, profile: () => null,
          isLoggedIn: () => false, canUseCustomerFeatures: () => false,
        } },
        { provide: MemberFiveDataService, useValue: {
          getMarketplaceOfferings: async () => ({ offerings: [], invalidRecords: 0 }),
          getActiveCategories: async () => [],
        } },
        { provide: ServiceReviewsService, useValue: {} },
        { provide: ServiceWishlistService, useValue: { ids: () => [] } },
      ],
    });
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/listings', OfferingWorkspacePage);
    page.userEvents.set([event]);

    page.applyBookingEvent(event.id);

    expect(page.bookingForm.getRawValue()).toMatchObject({
      eventId: event.id, eventType: 'Graduation', eventDate: event.startDate,
      guestsCount: event.guestsCount, location: 'Abdoun, Amman',
    });
  });
});
