import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AiService } from '@core/ai/ai.service';
import { CompaniesApiService } from '@core/api/companies-api.service';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { Product } from '../../marketplace/data-access/marketplace.models';
import { ProductDetailsService } from '../../marketplace/data-access/product-details.service';
import { ProductService } from '../../marketplace/data-access/product.service';
import { MarketplaceModule } from '../../marketplace/marketplace-module';
import { ProductDetailsComponent } from '../../marketplace/pages/product-details/product-details';
import { CartService } from '../../shop/data-access/cart.service';
import { RentalProduct } from '../data-access/rental-quote';
import { RentalService } from '../data-access/rental.service';
import { RentalsModule } from '../rentals-module';
import { RentalDetails } from './rental-details';

describe('Rental details availability assistant', () => {
  const sofa: RentalProduct = {
    id: '66', companyId: '5', companyName: 'Cycle Equipment Demo', categoryId: '1',
    name: 'Charcoal Two Seater Lounge Sofa', stock: 100, dailyRate: 30,
    salePrice: null, deliveryFee: 20, minimumDays: 1,
  };
  const secondOffer: RentalProduct = {
    ...sofa, id: '73', companyId: '1', companyName: 'Demo Equipment Co.', stock: 100,
  };
  const marketplaceSofa: Product = {
    id: sofa.id, name: sofa.name, companyId: sofa.companyId, categoryId: sofa.categoryId,
    company: 'Cycle Equipment Demo', category: 'Furniture', offerType: 'rent', status: 'active',
    quantity: sofa.stock, totalQuantity: sofa.stock, dailyRentalPrice: sofa.dailyRate,
    deliveryFee: sofa.deliveryFee, salePrice: 0, weeklyRentalPrice: 0, imageUrl: '',
    rating: 0, condition: 'good', location: 'Amman', description: 'Rental demo sofa',
    rentalTerms: { minimumDays: sofa.minimumDays },
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.removeItem('eventora-language');
  });

  it.each([
    { entry: 'marketplace', language: 'en' as const, button: 'Ask AI to explain these availability options', mainQuantity: '100 item(s)', secondQuantity: '30 item(s)' },
    { entry: 'rentals', language: 'ar' as const, button: 'اسألي الذكاء الاصطناعي عن خيارات التوفّر', mainQuantity: '100 قطعة', secondQuantity: '30 قطعة' },
  ])('blocks unavailable cart selections and explains supplier splits from $entry', async ({
    entry, language, button, mainQuantity, secondQuantity,
  }) => {
    const json = vi.fn().mockResolvedValue({ data: { option: 'split', answer: 'Two fabric chairs' } });
    TestBed.configureTestingModule({
      imports: [MarketplaceModule, RentalsModule],
      providers: [
        provideRouter([
          { path: 'marketplace/products/:id', component: ProductDetailsComponent },
          { path: 'rentals/:productId', component: RentalDetails },
        ]),
        { provide: AiService, useValue: { json } },
        { provide: AuthService, useValue: {
          ready: Promise.resolve(),
          profile: () => null,
          canUseCustomerFeatures: () => true,
        } },
        { provide: CompaniesApiService, useValue: {} },
        { provide: CartService, useValue: { items: () => [] } },
        { provide: ProductDetailsService, useValue: {} },
        { provide: ProductService, useValue: {
          getProduct: () => of(marketplaceSofa),
          getProducts: () => of([marketplaceSofa]),
          getCategories: () => of([]),
          getCompanies: () => of([]),
          getReviews: () => of([]),
        } },
        { provide: RentalService, useValue: {
          loadProduct: () => of(sofa),
          loadRentableProducts: () => of([sofa, secondOffer]),
          loadReservations: () => of([
            { productId: '66', companyId: '5', startDate: '2026-12-29', endDate: '2026-12-29', quantity: null, kind: 'block' },
          ]),
        } },
      ],
    });
    TestBed.inject(LanguageService).setLanguage(language);

    const fromMarketplace = entry === 'marketplace';
    const productUrl = fromMarketplace ? '/marketplace/products/66' : '/rentals/66';
    const harness = await RouterTestingHarness.create(productUrl + '?quantity=130');
    let page = harness.routeNativeElement!;
    const day = (date: string) => page.querySelector<HTMLButtonElement>(`[data-date="${date}"]`)!;
    if (fromMarketplace) {
      await vi.waitFor(() => {
        harness.detectChanges();
        expect(day('2026-12-30')?.classList.contains('insufficient')).toBe(true);
      });
      expect(day('2026-12-30').disabled).toBe(true);
      day('2026-12-30').click();
      harness.detectChanges();
      expect(page.querySelector<HTMLButtonElement>('#rent button[type="submit"]')?.disabled).toBe(true);
      const advisor = page.querySelector<HTMLAnchorElement>('#rent a[href^="/rentals/66"]')!;
      const { pathname, search } = new URL(advisor.href);
      expect(Object.fromEntries(new URLSearchParams(search))).toEqual({ quantity: '130' });
      await harness.navigateByUrl(pathname + search, RentalDetails);
      page = harness.routeNativeElement!;
    }
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(day('2026-12-30')?.disabled).toBe(false);
    });

    expect(day('2026-12-29').disabled).toBe(true);
    expect(day('2026-12-30').classList.contains('insufficient')).toBe(true);
    day('2026-12-30').click();
    harness.detectChanges();
    expect(day('2026-12-30').disabled).toBe(true);
    expect(day('2026-12-31').disabled).toBe(false);
    day('2026-12-31').click();
    harness.detectChanges();

    const heading = page.querySelector('#rental-alternatives-title');
    expect(heading?.nextElementSibling?.matches('.multi-company-plan')).toBe(true);
    const links = Array.from(page.querySelectorAll<HTMLAnchorElement>('.multi-company-plan a'));
    expect(links.map(link => link.href.split('?')[0].split('/').at(-1))).toEqual(['66', '73']);
    expect(links.map(link => new URL(link.href).searchParams.get('quantity'))).toEqual(['100', '30']);
    const ask = Array.from(page.querySelectorAll('button')).find(control => control.textContent?.trim() === button);
    expect(ask?.disabled).toBe(false);
    ask!.click();
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(json).toHaveBeenCalledTimes(1);
      expect(page.querySelector('.availability-chat .chat-assistant')?.textContent).toContain(sofa.name);
    });

    const reply = page.querySelector('.availability-chat .chat-assistant')!;
    expect(reply.textContent).not.toContain('Two fabric chairs');
    const allocations = Array.from(reply.querySelectorAll('li')).map(item => item.textContent);
    expect(allocations).toEqual([
      expect.stringContaining(mainQuantity),
      expect.stringContaining(secondQuantity),
    ]);
    expect(allocations[0]).toContain(sofa.companyName);
    expect(allocations[1]).toContain(secondOffer.companyName);
  });
});
