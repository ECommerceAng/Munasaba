import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AiService } from '@core/ai/ai.service';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { ProductService } from '../../marketplace/data-access/product.service';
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
    ...sofa, id: '73', companyId: '1', companyName: 'Demo Equipment Co.', stock: 1,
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
    { language: 'en' as const, button: 'Ask AI to explain these availability options', mainQuantity: '100 item(s)', secondQuantity: '1 item(s)' },
    { language: 'ar' as const, button: 'اسألي الذكاء الاصطناعي عن خيارات التوفّر', mainQuantity: '100 قطعة', secondQuantity: '1 قطعة' },
  ])('shows the 100 + 1 sofa split and exact catalog name in $language', async ({
    language, button, mainQuantity, secondQuantity,
  }) => {
    const json = vi.fn().mockResolvedValue({ data: { option: 'split', answer: 'Two fabric chairs' } });
    TestBed.configureTestingModule({
      imports: [RentalsModule],
      providers: [
        provideRouter([{ path: 'rentals/:productId', component: RentalDetails }]),
        { provide: AiService, useValue: { json } },
        { provide: AuthService, useValue: { canUseCustomerFeatures: () => true } },
        { provide: CartService, useValue: { items: () => [] } },
        { provide: ProductService, useValue: { getProducts: () => of([]) } },
        { provide: RentalService, useValue: {
          loadProduct: () => of(sofa),
          loadRentableProducts: () => of([sofa, secondOffer]),
          loadReservations: () => of([]),
        } },
      ],
    });
    TestBed.inject(LanguageService).setLanguage(language);

    const harness = await RouterTestingHarness.create(
      '/rentals/66?startDate=2026-12-26&endDate=2026-12-30&quantity=101',
    );
    const page = harness.routeNativeElement!;
    const quantity = page.querySelector<HTMLInputElement>('input[formcontrolname="quantity"]')!;
    quantity.value = '';
    quantity.dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();
    quantity.value = '101';
    quantity.dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();

    const heading = page.querySelector('#rental-alternatives-title');
    expect(heading?.nextElementSibling?.matches('.multi-company-plan')).toBe(true);
    const links = Array.from(page.querySelectorAll<HTMLAnchorElement>('.multi-company-plan a'));
    expect(links.map(link => link.href.split('?')[0].split('/').at(-1))).toEqual(['66', '73']);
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
