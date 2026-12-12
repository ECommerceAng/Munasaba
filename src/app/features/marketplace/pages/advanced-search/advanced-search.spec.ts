import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { CurrencyService } from '@core/i18n/currency.service';
import { AdvancedSearchComponent } from './advanced-search';
import { ProductService } from '../../data-access/product.service';
import { Product } from '../../data-access/marketplace.models';
import { MarketplaceModule } from '../../marketplace-module';

const product = (id: string, changes: Partial<Product> = {}): Product => ({
  id, name: 'Event chair', companyId: '5', categoryId: '1', company: 'Equipment Co', category: 'Chairs',
  description: 'White chair', location: 'Amman', imageUrl: '', salePrice: 25, dailyRentalPrice: 3,
  weeklyRentalPrice: 15, quantity: 10, stockVerified: true, condition: 'new', rating: 0, offerType: 'sale', ...changes,
});

describe('Advanced search filters and result tabs', () => {
  let page: AdvancedSearchComponent;
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [MarketplaceModule], providers: [
      { provide: AuthService, useValue: { canUseCustomerFeatures: () => false } },
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } },
      { provide: ProductService, useValue: {
        getProducts: () => of([]), getCategories: () => of([]), getReviews: () => of([]),
        getCompanies: () => of([]), getServices: () => of([]),
      } },
    ] });
    page = TestBed.createComponent(AdvancedSearchComponent).componentInstance;
  });

  it('sorts numeric prices both ways and keeps missing prices last', () => {
    page.products.set([product('1', { salePrice: '100' as unknown as number }), product('2', { salePrice: 9 }),
      product('3', { salePrice: 0 }), product('4', { salePrice: NaN }), product('5', { salePrice: 25 })]);
    page.sort.set('price');
    expect(page.filteredProducts().map(p => p.id)).toEqual(['2', '5', '1', '4', '3']);
    page.sort.set('price-desc');
    expect(page.filteredProducts().map(p => p.id)).toEqual(['1', '5', '2', '4', '3']);
  });
  it('updates displayed amounts and price filters with the selected currency without changing stored prices', () => {
    const fixture = TestBed.createComponent(AdvancedSearchComponent);
    fixture.detectChanges();
    const view = fixture.componentInstance;
    const currency = TestBed.inject(CurrencyService);
    const previous = currency.currency();
    try {
      currency.apply('JOD');
      view.products.set([product('1'), product('2', { salePrice: 100 })]);
      view.sort.set('price');
      fixture.detectChanges();
      const price = () => (fixture.nativeElement as HTMLElement).querySelector('.result-price')!.textContent!;
      expect(price()).toContain('25.00');
      currency.apply('USD');
      fixture.detectChanges();
      expect(price()).toContain('$35.25');
      view.setPriceFilter('max', 70.5);
      expect(view.maxPrice()).toBeCloseTo(50);
      expect(view.filteredProducts().map(p => p.id)).toEqual(['1']);
      currency.apply('EUR');
      fixture.detectChanges();
      expect(price()).toContain('€32.50');
      expect(view.displayedMaxPrice()).toBeCloseTo(65);
      expect(view.products()[0].salePrice).toBe(25);
    } finally { currency.apply(previous); }
  });
  it('defaults every result tab to newest insertion order while preserving explicit price sorting', () => {
    page.services.set([
      { id: '2', name: 'A', company: 'Supplier', category: '', location: '', description: '', price: 5 },
      { id: '10', name: 'Z', company: 'Supplier', category: '', location: '', description: '', price: 20 },
    ]);
    page.companies.set([
      { id: '2', name: 'A', category: '', description: '', location: '' },
      { id: '10', name: 'Z', category: '', description: '', location: '' },
    ]);
    page.selectTab('services');
    expect(page.sort()).toBe('newest');
    expect(page.filteredServices().map((s) => s.id)).toEqual(['10', '2']);
    page.sort.set('price');
    expect(page.filteredServices().map((s) => s.id)).toEqual(['2', '10']);
    page.selectTab('companies');
    expect(page.filteredCompanies().map((c) => c.id)).toEqual(['10', '2']);
  });
  it('uses the selected daily or weekly rental rate for sorting and price bounds', () => {
    page.products.set([product('1'), product('2', { offerType: 'rent', dailyRentalPrice: 3, weeklyRentalPrice: 30 })]);
    page.sort.set('price');
    expect(page.filteredProducts().map(p => p.id)).toEqual(['2', '1']);
    page.priceBasis.set('weekly');
    expect(page.filteredProducts().map(p => p.id)).toEqual(['1', '2']);
    page.maxPrice.set(26);
    expect(page.filteredProducts().map(p => p.id)).toEqual(['1']);
  });
  it('sorts real review ratings first, breaks ties by price and leaves unrated last', () => {
    page.products.set([product('1', { rating: 5, salePrice: 100 }), product('2', { rating: 5, salePrice: 9 }), product('3')]);
    page.reviews.set([{ targetId: '1', targetType: 'product', rating: 2, customerName: 'Customer', comment: '', date: '' }]);
    page.sort.set('rating');
    expect(page.filteredProducts().map(p => p.id)).toEqual(['2', '1', '3']);
    page.minRating.set(4);
    expect(page.filteredProducts().map(p => p.id)).toEqual(['2']);
  });
  it('combines identity, text, stock, condition, type and price filters without mutating input', () => {
    const items = [product('1'), product('2', { stockVerified: false }), product('3', { companyId: '6' }), product('4', { quantity: 1 })];
    page.products.set(items); page.query.set('CHAIR'); page.location.set('amm'); page.companyId.set('5');
    page.category.set('1'); page.condition.set('new'); page.offerType.set('sale'); page.minQuantity.set(2);
    page.minPrice.set(20); page.maxPrice.set(30);
    expect(page.filteredProducts().map(p => p.id)).toEqual(['1']);
    expect(items.map(p => p.id)).toEqual(['1', '2', '3', '4']);
    page.minQuantity.set(0.75);
    expect(page.quantityError()).not.toBe(''); expect(page.filteredProducts()).toEqual([]);
    page.resetFilters();
    expect(page.filteredProducts().map(p => p.id)).toEqual(['4', '3', '2', '1']);
  });
  it('rejects invalid price ranges and resets all filters', () => {
    page.products.set([product('1')]); page.minPrice.set(50); page.maxPrice.set(10);
    expect(page.priceError()).not.toBe(''); expect(page.filteredProducts()).toEqual([]);
    page.resetFilters(); expect(page.filteredProducts()).toHaveLength(1);
    page.minPrice.set(-1); expect(page.filteredProducts()).toEqual([]);
  });
  it('filters services by company ID and kind without applying hidden product filters', () => {
    page.services.set([
      { id: '1', name: 'Hall', type: 'venue', companyId: '6', company: 'Provider', location: 'Amman', category: 'Venues', description: '', price: 350, pricingType: 'perDay' },
      { id: '2', name: 'Photo', type: 'service', companyId: '6', company: 'Provider', location: 'Amman', category: 'Photo', description: '', price: 100 },
    ]);
    page.category.set('product-category'); page.condition.set('used'); page.companyId.set('6'); page.serviceType.set('venue');
    expect(page.filteredServices().map(s => s.id)).toEqual(['1']);
    expect(page.serviceUnit(page.filteredServices()[0])).toBe(' / day');
    page.companyId.set('5'); expect(page.filteredServices()).toEqual([]);
  });
  it('renders only the chosen result section and preserves the search when changing tabs', async () => {
    const fixture = TestBed.createComponent(AdvancedSearchComponent); fixture.detectChanges();
    const component = fixture.componentInstance;
    component.query.set('Test'); component.products.set([product('1', { name: 'Test chair' })]);
    component.services.set([{ name: 'Test service', company: 'Provider', category: '', location: '', description: '', price: 10 }]);
    component.companies.set([{ name: 'Test company', category: '', location: '', description: '' }]);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('#search-results')!.textContent).toContain('Test chair');
    (root.querySelector('#services-tab') as HTMLButtonElement).click(); fixture.detectChanges();
    expect(root.querySelector('#search-results')!.textContent).toContain('Test service');
    expect(root.querySelector('#search-results')!.textContent).not.toContain('Test chair');
    (root.querySelector('#companies-tab') as HTMLButtonElement).click(); fixture.detectChanges();
    expect(root.querySelector('#search-results')!.textContent).toContain('Test company');
    expect(component.query()).toBe('Test');
  });
  it('keeps endpoint failures scoped to the affected result tab', () => {
    const api = TestBed.inject(ProductService);
    vi.spyOn(api, 'getServices').mockReturnValue(throwError(() => new Error('Offline')));
    page.ngOnInit();
    expect(page.errors().services).not.toBe(''); expect(page.errors().products).toBe('');
    expect(page.loading().services).toBe(false);
  });
});
