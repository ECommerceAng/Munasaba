import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from '@core/auth/auth.service';
import { MemberFiveDataService } from '../../services/data-access/member-five-data.service';
import { Offering } from '../../services/data-access/offering.model';
import { Booking } from '../../services/data-access/booking.model';
import { ManageServices } from '../pages/manage-services';
import { ManageBookings } from '../pages/manage-bookings';
import { SellerHome } from '../pages/seller-home/seller-home';
import { SupplierWorkspace } from '../pages/supplier-workspace';
import { SellerModule } from '../seller-module';
import { SupplierSnapshot, SupplierWorkspaceService } from './supplier-workspace.service';
import { SharedModule } from '@shared/shared-module';
import { Navbar } from '@shared/components/navbar/navbar';
import { accountSession } from '@core/auth/account-access.testing';
import { UserRole, UserStatus } from '@core/models/user.model';

describe('Provider screens refresh after asynchronous API responses', () => {
  const company = { id: '6', name: 'Cycle Services Demo' };
  const listing = {
    id: '37', title: 'Cycle Test Photography', kind: 'service', category: 'Photography',
    city: 'Amman', area: '', images: [], packages: [], priceFrom: 100,
    priceUnit: 'event', active: true,
  } as unknown as Offering;
  const booking = {
    id: 'b1', userId: '25', offeringTitle: listing.title, bookingType: 'service',
    bookingDate: '2099-12-20', createdAt: '2026-12-10', status: 'pending', totalPrice: 100,
  } as Booking;
  let data: {
    getSignedInUser: ReturnType<typeof vi.fn>;
    getManageableOfferings: ReturnType<typeof vi.fn>;
    getActiveCategories: ReturnType<typeof vi.fn>;
    getSellerBookings: ReturnType<typeof vi.fn>;
    getCustomer: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    data = {
      getSignedInUser: vi.fn(async () => ({ user: { id: '27' }, serviceCompany: company })),
      getManageableOfferings: vi.fn(async () => [listing]),
      getActiveCategories: vi.fn(async () => []),
      getSellerBookings: vi.fn(async () => [booking]),
      getCustomer: vi.fn(async () => ({ id: '25', fullName: 'Cycle Customer', email: 'customer@example.com' })),
    };
    TestBed.configureTestingModule({
      imports: [ManageServices, ManageBookings],
      providers: [
        provideRouter([{ path: 'services', component: ManageServices }, { path: 'bookings', component: ManageBookings }]),
        { provide: AuthService, useValue: {
          ready: Promise.resolve(), profile: () => ({ email: 'provider@example.com' }),
          firebaseUser: () => ({ uid: 'provider-uid' }),
        } },
        { provide: MemberFiveDataService, useValue: data },
      ],
    });
  });

  it('shows services without requiring another click to finish loading', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/services', ManageServices);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    await harness.fixture.whenStable();
    expect(data.getManageableOfferings).toHaveBeenCalledWith('6');
    expect(harness.routeNativeElement!.querySelector('.provider-listings-grid')?.textContent).toContain(listing.title);
    expect(harness.routeNativeElement!.querySelector('.loading-state')).toBeNull();
  });

  it('shows the booking and customer name and email after both API requests', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/bookings', ManageBookings);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    await harness.fixture.whenStable();
    expect(data.getSellerBookings).toHaveBeenCalledWith('6');
    expect(data.getCustomer).toHaveBeenCalledWith('25');
    const card = harness.routeNativeElement!.querySelector('.booking-card');
    expect(card?.textContent).toContain('Cycle Customer');
    expect(card?.textContent).toContain('customer@example.com');
    expect(card?.textContent).toContain(listing.title);
  });

  it('refreshes paid status in both the booking card and open details when the provider returns', async () => {
    data.getSellerBookings.mockResolvedValue([{ ...booking, status: 'confirmed', payment: { status: 'unpaid', isMock: true } }]);
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/bookings', ManageBookings);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    await harness.fixture.whenStable();
    page.viewDetails(page.bookings()[0]);
    expect(page.isPaid(page.selectedBooking()!)).toBe(false);
    data.getSellerBookings.mockResolvedValue([{ ...booking, status: 'confirmed', paymentStatus: 'paid', payment: { status: 'paid', isMock: true } }]);
    window.dispatchEvent(new Event('focus'));
    await vi.waitFor(() => expect(page.isPaid(page.bookings()[0])).toBe(true));
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement!.querySelector('.payment-info')?.textContent?.trim()).toBe('Paid');
    expect(page.selectedBooking()?.payment?.status).toBe('paid');
    expect(data.getCustomer).toHaveBeenCalledTimes(1);
    expect(page.loading()).toBe(false);
  });
  it('polls payment updates without a manual refresh and stops after leaving the page', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const harness = await RouterTestingHarness.create();
      const page = await harness.navigateByUrl('/bookings', ManageBookings);
      await vi.waitFor(() => expect(page.loading()).toBe(false));
      await harness.fixture.whenStable();
      data.getSellerBookings.mockResolvedValue([{ ...booking, payment: { status: 'paid', isMock: true } }]);
      await vi.advanceTimersByTimeAsync(20000);
      expect(page.bookings()[0].payment?.status).toBe('paid');
      expect(data.getSellerBookings).toHaveBeenCalledTimes(2);
      page.ngOnDestroy();
      await vi.advanceTimersByTimeAsync(40000);
      expect(data.getSellerBookings).toHaveBeenCalledTimes(2);
    } finally { vi.useRealTimers(); }
  });
  it('does not show an old paid flag when the current payment has been refunded', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/bookings', ManageBookings);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    expect(page.isPaid({ ...booking, paymentStatus: 'paid', payment: { status: 'refunded', isMock: true } })).toBe(false);
  });
  it('does not delete a listing when its confirmation is cancelled', async () => {
    const removeOffering = vi.fn();
    Object.assign(data, { removeOffering });
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/services', ManageServices);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    await harness.fixture.whenStable();
    const root = harness.routeNativeElement!;
    const confirmation = root.querySelector<HTMLDialogElement>('dialog.provider-confirm')!;
    // jsdom does not implement the native dialog top-layer methods.
    confirmation.showModal = () => { confirmation.open = true; };
    confirmation.close = () => { confirmation.open = false; };
    root.querySelector<HTMLButtonElement>('[aria-label="Delete listing Cycle Test Photography"]')!.click();
    await harness.fixture.whenStable();
    expect(confirmation.open).toBe(true);
    expect(removeOffering).not.toHaveBeenCalled();
    confirmation.querySelector<HTMLButtonElement>('button')!.click();
    expect(confirmation.open).toBe(false);
    expect(removeOffering).not.toHaveBeenCalled();
  });

  it('does not reject a booking when its confirmation is cancelled', async () => {
    const updateBookingStatus = vi.fn();
    Object.assign(data, { updateBookingStatus });
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/bookings', ManageBookings);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    await harness.fixture.whenStable();
    const root = harness.routeNativeElement!;
    const rejectButton = [...root.querySelectorAll<HTMLButtonElement>('.workflow-actions button')]
      .find(button => button.textContent?.trim() === 'Reject')!;
    const confirmation = root.querySelector<HTMLDialogElement>('dialog.provider-confirm')!;
    confirmation.showModal = () => { confirmation.open = true; };
    confirmation.close = () => { confirmation.open = false; };
    rejectButton.click();
    await harness.fixture.whenStable();
    expect(confirmation.open).toBe(true);
    expect(updateBookingStatus).not.toHaveBeenCalled();
    confirmation.querySelector<HTMLButtonElement>('button')!.click();
    expect(confirmation.open).toBe(false);
    expect(updateBookingStatus).not.toHaveBeenCalled();
  });

  it('shows an API failure instead of leaving the loading screen displayed', async () => {
    data.getManageableOfferings.mockRejectedValue(new Error('Services API unavailable'));
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/services', ManageServices);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement!.querySelector('.error-state')?.textContent).toContain('Services API unavailable');
    expect(harness.routeNativeElement!.querySelector('.loading-state')).toBeNull();
  });

  it('shows helpful next steps when it has no booking requests', async () => {
    data.getSellerBookings.mockResolvedValue([]);
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/bookings', ManageBookings);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement!.querySelector('.empty-state')?.textContent).toContain('No requests have been received');
    expect(harness.routeNativeElement!.querySelector('.empty-state a')?.getAttribute('href')).toBe('/seller/services');
    expect(data.getCustomer).not.toHaveBeenCalled();
  });
});

describe('Seller dashboard page access', () => {
  it('keeps report payment counts and collected revenue in the selected date range', async () => {
    const snapshot = {
      company: { name: 'My company' }, products: [], orders: [], rentals: [], blocks: [], services: [{ id: 's1', name: 'Photography' }],
      bookings: [
        { id: 'b1', serviceId: 's1', createdAt: '2027-01-10', status: 'completed', totalPrice: 100, payment: { status: 'paid' } },
        { id: 'b2', serviceId: 's1', createdAt: '2027-02-10', status: 'confirmed', totalPrice: 30, payment: { status: 'paid' } },
        { id: 'b3', serviceId: 's1', createdAt: '2027-02-11', status: 'confirmed', totalPrice: 80, payment: { status: 'pending' } },
        { id: 'b4', serviceId: 's1', createdAt: '2027-02-12', status: 'cancelled', totalPrice: 50, payment: { status: 'refunded' } },
      ],
    } as unknown as SupplierSnapshot;
    TestBed.configureTestingModule({ imports: [SellerModule], providers: [
      provideRouter([{ path: 'test-financial-reports', component: SupplierWorkspace, data: { view: 'reports' } }]),
      { provide: AuthService, useValue: { role: () => 'serviceProvider' } },
      { provide: SupplierWorkspaceService, useValue: { load: async () => snapshot } },
    ] });
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/test-financial-reports', SupplierWorkspace);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    await harness.fixture.whenStable();
    expect(page.reportPayments).toEqual({ total: 4, paid: 2, unpaid: 1, refunded: 1 });
    expect(page.revenue.total).toBe(130);
    const root = harness.routeNativeElement!;
    const fromInput = root.querySelector<HTMLInputElement>('.report-filters input')!;
    fromInput.value = '2027-02-01';
    fromInput.dispatchEvent(new Event('input'));
    await harness.fixture.whenStable();
    expect(page.revenue.total).toBe(30);
    expect(root.querySelector('[data-payment-count="paid"]')?.textContent?.trim()).toBe('1');
    expect(root.querySelector('[data-payment-count="unpaid"]')?.textContent?.trim()).toBe('1');
    expect(root.querySelector('[data-payment-count="refunded"]')?.textContent?.trim()).toBe('1');
    expect(root.querySelectorAll('.financial-table tbody tr')).toHaveLength(3);
  });
  it('opens the booking calendar first and preserves the availability draft when switching panels', async () => {
    const snapshot = { company: { name: 'My company' }, products: [], orders: [], rentals: [], services: [{ id: 's1', name: 'Photography' }], bookings: [], blocks: [] } as unknown as SupplierSnapshot;
    const block = vi.fn(async () => {});
    TestBed.configureTestingModule({
      imports: [SellerModule],
      providers: [
        provideRouter([{ path: 'test-service-availability', component: SupplierWorkspace, data: { view: 'calendar' } }]),
        { provide: AuthService, useValue: { role: () => 'serviceProvider' } },
        { provide: SupplierWorkspaceService, useValue: { load: async () => snapshot, block } },
      ],
    });
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/test-service-availability', SupplierWorkspace);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    await harness.fixture.whenStable();
    const root = harness.routeNativeElement!;
    const panel = (name: string) => root.querySelector<HTMLElement>('#availability-' + name)!;
    expect(panel('calendar').hidden).toBe(false);
    expect(panel('create').hidden).toBe(true);
    expect(panel('closed').hidden).toBe(true);
    root.querySelector<HTMLButtonElement>('#availability-tab-create')!.click();
    await harness.fixture.whenStable();
    expect(panel('create').hidden).toBe(false);
    page.serviceId = 's1'; page.start = '2027-05-20'; page.end = '2027-05-20';
    page.availabilityPanel.set('closed'); await harness.fixture.whenStable();
    page.availabilityPanel.set('create'); await harness.fixture.whenStable();
    expect(page.serviceId).toBe('s1');
    expect(page.start).toBe('2027-05-20');
    await page.block(); await harness.fixture.whenStable();
    expect(block).toHaveBeenCalledWith('s1', '2027-05-20', '2027-05-20', '09:00', '17:00');
    expect(panel('closed').hidden).toBe(false);
    expect(panel('create').hidden).toBe(true);
  });
  it.each(['equipmentOwner', 'serviceProvider'])('exposes the %s pages without exposing the other role’s workflows', async (role) => {
    TestBed.configureTestingModule({
      imports: [SellerModule],
      providers: [
        provideRouter([{ path: 'seller/home', component: SellerHome }]),
        { provide: AuthService, useValue: {
          profile: () => ({ fullName: 'Test supplier' }),
          canManageEquipment: () => role === 'equipmentOwner',
          canManageServices: () => role === 'serviceProvider',
          accountActive: () => true,
        } },
        { provide: SupplierWorkspaceService, useValue: { load: async () => ({
          company: { name: 'My test company' }, products: [], orders: [], rentals: [], services: [], bookings: [], blocks: [],
        }) } },
      ],
    });
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/seller/home', SellerHome);
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    await harness.fixture.whenStable();
    const paths = [...harness.routeNativeElement!.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    const common = ['/seller/company', '/seller/packages', '/seller/rfqs', '/seller/reports'];
    const equipment = ['/seller/manage-products', '/seller/inventory-management', '/seller/orders', '/seller/quotes', '/seller/rentals', '/seller/availability', '/seller/contracts'];
    const provider = ['/seller/services', '/seller/manage-bookings', '/seller/service-availability'];
    expect(paths).toEqual(expect.arrayContaining([...common, ...(role === 'equipmentOwner' ? equipment : provider)]));
    for (const path of role === 'equipmentOwner' ? provider : equipment) expect(paths).not.toContain(path);
    expect(new Set(paths).size).toBe(paths.length);
    const createdAt = new Date().toISOString();
    page.data.set({ ...page.data()!,
      orders: [{ createdAt, payment: { status: 'paid' }, totalPrice: 100 }, { createdAt, payment: { status: 'pending' }, totalPrice: 900 }, { createdAt: '2000-01-01', payment: { status: 'refunded' }, totalPrice: 400 }],
      rentals: [{ createdAt, payment: { status: 'paid', paidAmount: 70 }, securityDeposit: 20, totalPrice: 90 }],
      bookings: [{ createdAt, payment: { status: 'paid' }, totalPrice: 50 }],
    } as unknown as SupplierSnapshot);
    expect(page.revenueChart().total).toBe(200);
    expect(page.revenueChart().parts.map(part => part.value)).toEqual([100, 50, 50]);
    expect(page.requestChart().total).toBe(4);
    expect(page.requestChart().months).toHaveLength(6);
    expect(page.requestChart().months.at(-1)?.count).toBe(4);
  });
});

describe('Supplier pages in the main navbar', () => {
  it.each([
    ['serviceProvider', 'active'],
    ['equipmentOwner', 'active'],
    ['serviceProvider', 'pending'],
    ['customer', 'active'],
    ['admin', 'active'],
  ] as [UserRole, UserStatus][])('shows only the %s / %s account links', async (role, status) => {
    const session = accountSession(role, '27', status);
    TestBed.configureTestingModule({
      imports: [SharedModule],
      providers: [
        provideRouter([{ path: 'navigation', component: Navbar }]),
        { provide: AuthService, useValue: session.auth },
      ],
    });
    const harness = await RouterTestingHarness.create('/navigation');
    await harness.fixture.whenStable();
    const nav = harness.routeNativeElement!.querySelector('.nav')!;
    const paths = [...nav.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    const supplier = ['serviceProvider', 'equipmentOwner'].includes(role) && status === 'active';
    expect(nav.closest('header')?.getAttribute('data-mode')).toBe(
      supplier ? role : role === 'serviceProvider' ? 'pendingSupplier' : role,
    );
    if (supplier) {
      expect(paths).toEqual(expect.arrayContaining(['/seller/packages', '/seller/rfqs', '/seller/reports', '/seller/company']));
      if (role === 'serviceProvider') {
        expect(paths).toEqual(expect.arrayContaining(['/seller/services', '/seller/manage-bookings', '/seller/service-availability']));
        expect(paths).not.toContain('/seller/manage-products');
        expect(paths).not.toContain('/seller/contracts');
      } else {
        expect(paths).toEqual(expect.arrayContaining(['/seller/manage-products', '/seller/quotes', '/seller/contracts']));
        expect(paths).not.toContain('/seller/manage-bookings');
      }
    } else {
      expect(paths).not.toContain('/seller/rfqs');
    }
    expect(new Set(paths).size).toBe(paths.length);
  });
});
