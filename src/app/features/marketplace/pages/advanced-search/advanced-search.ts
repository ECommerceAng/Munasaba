import { newestFirst } from '@core/models/newest-first';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { CurrencyService } from '@core/i18n/currency.service';
import { FilterChip } from '@shared/components/filter-panel';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ProductService } from '../../data-access/product.service';
import {
  getAverageProductRating,
  getProductImage,
  newestProducts,
  MarketplaceCompany,
  MarketplaceService,
  Product,
  ProductCategory,
  ProductReview,
} from '../../data-access/marketplace.models';

type ResultTab = 'products' | 'services' | 'companies';

@Component({
  selector: 'app-advanced-search',
  standalone: false,
  templateUrl: './advanced-search.html',
  styleUrl: './advanced-search.scss',
})
export class AdvancedSearchComponent implements OnInit {
  /** Mobile drawer state of the shared filter panel. */
  readonly filtersOpen = signal(false);
  /** Removable chips for the shared filter panel, limited to filters that apply to the active tab. */
  readonly filterChips = computed<FilterChip[]>(() => {
    const tab = this.activeTab();
    const chips: FilterChip[] = [];
    const add = (show: unknown, label: string, remove: () => void) => { if (show) chips.push({ label, remove }); };
    add(this.query().trim(), '“' + this.query().trim() + '”', () => this.query.set(''));
    add(this.companyId(), this.companies().find((c) => c.id === this.companyId())?.name || 'Company not found', () => this.companyId.set(''));
    add(this.location(), this.location(), () => this.location.set(''));
    if (tab === 'products') {
      add(this.category(), this.categories().find((c) => c.id === this.category())?.name || 'Category not found', () => this.category.set(''));
      add(this.offerType(), this.offerType() === 'rent' ? 'For rent' : 'For sale', () => this.offerType.set(''));
      add(this.condition(), this.condition(), () => this.condition.set(''));
      add(this.minRating() > 0, '★ ' + this.minRating() + '+', () => this.minRating.set(0));
      add(this.minQuantity() != null, '≥ ' + this.minQuantity(), () => this.minQuantity.set(null));
      add(this.inStockOnly(), 'In stock only', () => this.inStockOnly.set(false));
      add(this.priceBasis() !== 'daily', 'Per week', () => this.priceBasis.set('daily'));
    }
    if (tab === 'services') {
      const labels: Record<string, string> = { service: 'Services', venue: 'Venues', catering: 'Catering' };
      add(this.serviceType(), labels[this.serviceType()] || this.serviceType(), () => this.serviceType.set(''));
    }
    if (tab !== 'companies') {
      add(this.minPrice() != null, '≥ ' + this.displayedMinPrice() + ' ' + this.currency.currency(), () => this.minPrice.set(null));
      add(this.maxPrice() != null, '≤ ' + this.displayedMaxPrice() + ' ' + this.currency.currency(), () => this.maxPrice.set(null));
    }
    return chips;
  });
  readonly auth = inject(AuthService);
  readonly currency = inject(CurrencyService);
  readonly displayedMinPrice = computed(() => this.minPrice() == null ? null : Math.round(this.currency.convert(this.minPrice()!) * 100) / 100);
  readonly displayedMaxPrice = computed(() => this.maxPrice() == null ? null : Math.round(this.currency.convert(this.maxPrice()!) * 100) / 100);
  setPriceFilter(which: 'min' | 'max', value: number | null): void {
    const amount = value == null ? null : this.currency.toJod(value);
    (which === 'min' ? this.minPrice : this.maxPrice).set(amount);
  }
  readonly activeTab = signal<ResultTab>('products');
  readonly query = signal('');
  readonly location = signal('');
  readonly companyId = signal('');
  readonly category = signal('');
  readonly offerType = signal('');
  readonly condition = signal('');
  readonly serviceType = signal('');
  readonly sort = signal('newest');
  readonly priceBasis = signal('daily');
  readonly minPrice = signal<number | null>(null);
  readonly maxPrice = signal<number | null>(null);
  readonly minRating = signal(0);
  readonly minQuantity = signal<number | null>(null);
  readonly inStockOnly = signal(false);
  readonly products = signal<Product[]>([]);
  readonly reviews = signal<ProductReview[]>([]);
  readonly services = signal<MarketplaceService[]>([]);
  readonly companies = signal<MarketplaceCompany[]>([]);
  readonly categories = signal<ProductCategory[]>([]);
  readonly loading = signal({ products: true, services: true, companies: true });
  readonly errors = signal({ products: '', services: '', companies: '' });
  readonly categoryError = signal('');
  readonly reviewError = signal('');
  readonly productImage = getProductImage;
  readonly conditions = computed(() =>
    [
      ...new Set(
        this.products()
          .map((p) => p.condition?.trim())
          .filter(Boolean),
      ),
    ].sort(),
  );
  readonly productCategories = computed(() =>
    this.categories().filter(
      (c) => !c.type || c.type === 'product' || this.products().some((p) => p.categoryId === c.id),
    ),
  );
  readonly priceError = computed(() => {
    const min = this.minPrice(),
      max = this.maxPrice();
    if (
      (min != null && (!Number.isFinite(min) || min < 0)) ||
      (max != null && (!Number.isFinite(max) || max < 0))
    )
      return 'Prices must be zero or greater.';
    return min != null && max != null && min > max
      ? 'Minimum price cannot exceed maximum price.'
      : '';
  });
  readonly quantityError = computed(() =>
    this.minQuantity() != null &&
    (!Number.isSafeInteger(this.minQuantity()) || this.minQuantity()! < 1)
      ? 'Quantity must be a positive whole number.'
      : '',
  );

  readonly filteredProducts = computed(() => {
    if (this.priceError() || this.quantityError()) return [];
    const selectedCategory = this.categories().find((c) => c.id === this.category());
    const results = newestProducts(this.products()).filter(
      (p) =>
        this.matchesQuery([p.name, p.company, p.category, p.location, p.description]) &&
        this.includes(p.location, this.location()) &&
        (!this.companyId() || p.companyId === this.companyId()) &&
        (!this.category() ||
          p.categoryId === this.category() ||
          (!p.categoryId && p.category === selectedCategory?.name)) &&
        (!this.offerType() || p.offerType === this.offerType()) &&
        (!this.condition() || p.condition?.trim() === this.condition()) &&
        (!this.minRating() || (this.getRating(p) ?? 0) >= this.minRating()) &&
        (!(this.inStockOnly() || this.minQuantity() != null) ||
          (p.stockVerified === true && p.quantity >= (this.minQuantity() ?? 1))) &&
        this.matchesPrice(this.getPrice(p)),
    );
    return results.sort((a, b) => {
      if (this.sort() === 'rating')
        return (
          (this.getRating(b) ?? 0) - (this.getRating(a) ?? 0) ||
          this.comparePrice(this.getPrice(a), this.getPrice(b))
        );
      if (this.sort() === 'price' || this.sort() === 'price-desc')
        return this.comparePrice(this.getPrice(a), this.getPrice(b), this.sort() === 'price-desc');
      if (this.sort() === 'name') return a.name.localeCompare(b.name);
      return 0;
    });
  });
  readonly filteredServices = computed(() => {
    if (this.priceError()) return [];
    const results = this.services().filter(
      (s) =>
        this.matchesQuery([s.name, s.company, s.category, s.location, s.description]) &&
        this.includes(s.location, this.location()) &&
        (!this.companyId() || s.companyId === this.companyId()) &&
        (!this.serviceType() || s.type === this.serviceType()) &&
        this.matchesPrice(this.validPrice(s.price)),
    );
    if (this.sort() === 'price' || this.sort() === 'price-desc')
      return results.sort((a, b) =>
        this.comparePrice(
          this.validPrice(a.price),
          this.validPrice(b.price),
          this.sort() === 'price-desc',
        ),
      );
    return this.sort() === 'name'
      ? results.sort((a, b) => a.name.localeCompare(b.name))
      : newestFirst(results);
  });
  readonly filteredCompanies = computed(() =>
    newestFirst(
      this.companies().filter(
        (c) =>
          this.matchesQuery([c.name, c.category, c.location, c.description]) &&
          this.includes(c.location, this.location()) &&
          (!this.companyId() || c.id === this.companyId()),
      ),
    ),
  );

  constructor(
    private productService: ProductService,
    private route: ActivatedRoute,
  ) {}

  ngOnInit(): void {
    this.query.set(this.route.snapshot.queryParamMap.get('q') || '');
    this.productService.getProducts().subscribe({
      next: (items) => {
        this.products.set(items);
        this.loaded('products');
      },
      error: () => this.failed('products', 'Could not load products from MockAPI.'),
    });
    this.productService
      .getCategories()
      .subscribe({
        next: (items) => this.categories.set(items.filter((c) => c.isActive !== false)),
        error: () => this.categoryError.set('Could not load product categories from MockAPI.'),
      });
    this.productService
      .getReviews()
      .subscribe({
        next: (items) => this.reviews.set(items),
        error: () =>
          this.reviewError.set(
            'Live reviews could not be loaded. Ratings use saved product values.',
          ),
      });
    this.productService.getServices().subscribe({
      next: (items) => {
        this.services.set(items);
        this.loaded('services');
      },
      error: () => this.failed('services', 'Could not load services. Check the MockAPI endpoint.'),
    });
    this.productService.getCompanies().subscribe({
      next: (items) => {
        this.companies.set(items);
        this.loaded('companies');
      },
      error: () =>
        this.failed('companies', 'Could not load companies. Check the MockAPI endpoint.'),
    });
  }

  private loaded(tab: ResultTab): void {
    this.loading.update((current) => ({ ...current, [tab]: false }));
  }
  private failed(tab: ResultTab, message: string): void {
    this.errors.update((current) => ({ ...current, [tab]: message }));
    this.loaded(tab);
  }
  private includes(value: unknown, search: string): boolean {
    return String(value ?? '')
      .toLowerCase()
      .includes(search.trim().toLowerCase());
  }
  private matchesQuery(values: unknown[]): boolean {
    return values.some((value) => this.includes(value, this.query()));
  }
  validPrice(value: unknown): number | null {
    const price = Number(value);
    return Number.isFinite(price) && price > 0 ? price : null;
  }
  getRating(product: Product): number | null {
    return getAverageProductRating(product.id, this.reviews(), product.rating);
  }
  getPrice(product: Product): number | null {
    return this.validPrice(
      product.offerType === 'rent'
        ? this.priceBasis() === 'weekly'
          ? product.weeklyRentalPrice
          : product.dailyRentalPrice
        : product.salePrice,
    );
  }
  private matchesPrice(price: number | null): boolean {
    if (this.minPrice() == null && this.maxPrice() == null) return true;
    return (
      price != null &&
      (this.minPrice() == null || price >= this.minPrice()!) &&
      (this.maxPrice() == null || price <= this.maxPrice()!)
    );
  }
  private comparePrice(a: number | null, b: number | null, descending = false): number {
    if (a == null) return b == null ? 0 : 1;
    if (b == null) return -1;
    return descending ? b - a : a - b;
  }
  serviceUnit(service: MarketplaceService): string {
    return { fixed: ' / booking', perPerson: ' / person', perHour: ' / hour', perDay: ' / day' }[
      service.pricingType || 'fixed'
    ];
  }
  selectTab(tab: ResultTab): void {
    this.activeTab.set(tab);
    if (tab !== 'products' && this.sort() === 'rating') this.sort.set('newest');
  }
  /** Filters already update live; Apply brings the results into view. */
  applyFilters(): void {
    document.getElementById('search-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  resetFilters(): void {
    this.query.set('');
    this.location.set('');
    this.companyId.set('');
    this.category.set('');
    this.offerType.set('');
    this.condition.set('');
    this.serviceType.set('');
    this.sort.set('newest');
    this.priceBasis.set('daily');
    this.minPrice.set(null);
    this.maxPrice.set(null);
    this.minRating.set(0);
    this.minQuantity.set(null);
    this.inStockOnly.set(false);
  }
}
