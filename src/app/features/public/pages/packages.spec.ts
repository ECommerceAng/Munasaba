import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { PublicModule } from '../public-module';
import { AuthService } from '@core/auth/auth.service';
import { MarketplacePackage, PackagesApiService } from '@core/api/packages-api.service';
import { CartService } from '../../shop/data-access/cart.service';
import { ProductService } from '../../marketplace/data-access/product.service';
import { MemberFiveDataService } from '../../services/data-access/member-five-data.service';
import { PackagesPage } from './packages';

describe('Compact package directory and request dialog', () => {
  let items: MarketplacePackage[];
  let request: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    items = Array.from({ length: 13 }, (_, i) => ({
      id: `bundle-${i}`, name: `Event Collection ${i}`, description: 'Complete event setup',
      company: i === 12 ? 'Garden Events' : 'Celebration Company', companyId: 'c1',
      serviceId: '', packageId: null, kind: 'bundle', price: 100, image: '', products: [], services: [],
    }));
    request = vi.fn(async () => ({ bookingNumber: 'BKG-internal' }));
    TestBed.configureTestingModule({ imports: [PublicModule], providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) } } },
      { provide: PackagesApiService, useValue: { list: async () => items, requestBundle: request } },
      { provide: AuthService, useValue: { ready: Promise.resolve(), firebaseUser: () => null, canUseCustomerFeatures: () => true } },
      { provide: CartService, useValue: {} }, { provide: ProductService, useValue: {} },
      { provide: MemberFiveDataService, useValue: {} },
    ] });
  });
  async function create() {
    const fixture = TestBed.createComponent(PackagesPage);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    dialog.showModal = vi.fn(() => dialog.setAttribute('open', ''));
    dialog.close = vi.fn(() => dialog.removeAttribute('open'));
    return { fixture, page: fixture.componentInstance, dialog };
  }
  it('shows six packages at a time without changing their source order', async () => {
    const { fixture, page } = await create();
    expect(fixture.nativeElement.querySelectorAll('.product-card')).toHaveLength(6);
    expect(page.pageCount()).toBe(3);
    page.changePage(2); fixture.detectChanges();
    expect(page.visible.map(p => p.id)).toEqual(items.slice(6, 12).map(p => p.id));
    page.changePage(3); fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.product-card')).toHaveLength(1);
  });
  it('searches every package and resets pagination instead of hiding later matches', async () => {
    const { fixture, page } = await create();
    page.changePage(3);
    page.query = 'garden events'; fixture.detectChanges();
    expect(page.currentPage()).toBe(1);
    expect(page.visible.map(p => p.id)).toEqual(['bundle-12']);
    page.query = ''; page.changePage(3); page.items.set(items.slice(0, 2));
    expect(page.currentPage()).toBe(1); expect(page.visible).toHaveLength(2);
  });
  it('keeps direct package links visible with their contents expanded', async () => {
    TestBed.overrideProvider(ActivatedRoute, { useValue: { snapshot: { paramMap: convertToParamMap({ id: 'bundle-12' }), queryParamMap: convertToParamMap({}) } } });
    const { fixture, page } = await create();
    expect(page.visible.map(p => p.id)).toEqual(['bundle-12']);
    expect(fixture.nativeElement.querySelector('.packages-pagination')).toBeNull();
    expect(fixture.nativeElement.querySelector('.package-extra').open).toBe(true);
  });
  it('opens the request immediately in a dialog and closes on Escape without sending it', async () => {
    const { fixture, page, dialog } = await create();
    expect(dialog.open).toBe(false);
    expect(fixture.nativeElement.querySelector('.package-extra').open).toBe(false);
    await page.requestBundle(items[0]); fixture.detectChanges();
    expect(dialog.showModal).toHaveBeenCalledTimes(1);
    expect(dialog.textContent).toContain(items[0].name);
    expect(request).not.toHaveBeenCalled();
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(dialog.close).toHaveBeenCalled(); expect(page.selectedBundle()).toBeNull();
  });
  it('preserves the selected package and event details when sending, then closes on success', async () => {
    const { fixture, page, dialog } = await create();
    await page.requestBundle(items[0]); fixture.detectChanges();
    page.request = { ...page.request, eventId: 'event-1', bookingDate: '2027-01-05', location: 'Amman' };
    await page.submitBundle(); fixture.detectChanges();
    expect(request).toHaveBeenCalledWith(items[0].id, expect.objectContaining({ eventId: 'event-1', bookingDate: '2027-01-05', location: 'Amman' }));
    expect(dialog.open).toBe(false); expect(page.success()).toContain(items[0].name);
    expect(page.success()).not.toContain('BKG-internal');
  });
  it('keeps a failed submission visible inside the dialog for correction', async () => {
    request.mockRejectedValueOnce(new Error('Date not available'));
    const { fixture, page, dialog } = await create();
    await page.requestBundle(items[0]); fixture.detectChanges();
    await page.submitBundle(); fixture.detectChanges();
    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain('Date not available');
    expect(page.selectedBundle()?.id).toBe(items[0].id);
  });
});
