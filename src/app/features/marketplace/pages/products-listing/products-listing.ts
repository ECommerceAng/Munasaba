import { AuthService } from '@core/auth/auth.service';
import { FilterChip } from '@shared/components/filter-panel';
import { CurrencyService } from '@core/i18n/currency.service';
import { ActivatedRoute, Router } from '@angular/router';
import { Component, OnInit, inject, signal } from '@angular/core';
import { ProductService } from '../../data-access/product.service';
import { getAverageProductRating, getProductImage, Product, ProductReview, ProductCategory, MarketplaceCompany, WishlistItem } from '../../data-access/marketplace.models';

@Component({ selector: 'app-products-listing', standalone: false, templateUrl: './products-listing.html' })
export class ProductsListingComponent implements OnInit {
  readonly auth = inject(AuthService);
  readonly currency = inject(CurrencyService);
  get displayedMaxPrice(): number | null {
    return this.maxPrice == null ? null : Math.round(this.currency.convert(this.maxPrice) * 100) / 100;
  }
  set displayedMaxPrice(value: number | null) {
    this.maxPrice = value == null ? null : this.currency.toJod(value);
  }
  products = signal<Product[]>([]);
  reviews = signal<ProductReview[]>([]);
  category = '';
  sort = 'newest';
  search = '';
  companyId = '';
  categoryRows = signal<ProductCategory[]>([]);
  companies = signal<MarketplaceCompany[]>([]);
  offerType = '';
  location = '';
  maxPrice: number | null = null;
  minRating: number | null = null;
  availableOn = '';
  loading = signal(true);
  error = signal('');
  wishlist = signal<WishlistItem[]>([]);
  savingId = signal<string | null>(null);
  wishlistMessage = signal('');
  filtersOpen = false;
  readonly skeletons = [1, 2, 3, 4, 5, 6];

  constructor(private productService: ProductService, private route: ActivatedRoute, private router: Router) {}
  getImage(product: Product): string { return getProductImage(product); }
  getRating(product: Product): number | null { return getAverageProductRating(product.id, this.reviews(), product.rating); }
  ngOnInit(): void {
    this.offerType = this.route.snapshot.queryParamMap.get('offerType') || '';
    this.companyId = this.route.snapshot.queryParamMap.get('companyId') || '';
    this.category = this.route.snapshot.queryParamMap.get('category') || '';
    this.productService.getCategories().subscribe({next: items => this.categoryRows.set(items.filter(c => !c.type || c.type === 'product')), error: () => this.categoryRows.set([])});
    this.productService.getCompanies().subscribe({next: items => this.companies.set(items), error: () => this.companies.set([])});
    this.productService.getProducts().subscribe({
      next: (products) => { this.products.set(products); this.loading.set(false); },
      error: () => { this.error.set('Could not load products. Check the MockAPI endpoint.'); this.loading.set(false); },
    });
    if (this.auth.canUseCustomerFeatures()) {
      this.productService.getWishlist().subscribe({ next: (items) => this.wishlist.set(items), error: () => this.wishlist.set([]) });
    }
    this.productService.getReviews().subscribe({
      next: (reviews) => this.reviews.set(reviews),
      error: () => this.reviews.set([]),
    });
  }
  resetFilters(): void {
    this.search = this.companyId = this.category = this.offerType = this.location = this.availableOn = '';
    this.maxPrice = this.minRating = null;
    void this.router.navigate([], {relativeTo:this.route, queryParams:{offerType:null,companyId:null},queryParamsHandling:'merge'});
  }
  trackById(_: number, product: Product): string | undefined { return product.id; }
  isSaved(product: Product): boolean { return this.wishlist().some((item) => item.productId === product.id); }
  toggleWishlist(product: Product): void {
    if (!product.id || this.savingId()) return;
    const saved = this.wishlist().find((item) => item.productId === product.id);
    this.savingId.set(product.id);
    this.wishlistMessage.set('');
    const done = () => this.savingId.set(null);
    const failed = () => { done(); this.wishlistMessage.set('Wishlist resource is unavailable in MockAPI. Check its endpoint.'); };
    if (saved?.id) {
      this.productService.removeWishlistItem(saved.id).subscribe({
        next: () => { this.wishlist.update((items) => items.filter((item) => item.id !== saved.id)); done(); },
        error: failed,
      });
      return;
    }
    this.productService.addToWishlist({ productId: product.id, productName: product.name, customerId: this.auth.profile()!.id }).subscribe({
      next: (item) => { this.wishlist.update((items) => [...items, item]); done(); },
      error: failed,
    });
  }
  get activeFilterCount(): number {
    return [this.category, this.companyId, this.location, this.availableOn].filter(Boolean).length
      + (this.maxPrice !== null && this.maxPrice !== undefined && String(this.maxPrice) !== '' ? 1 : 0)
      + (this.minRating !== null ? 1 : 0);
  }
  /** Chips for the shared filter panel; each one clears one sidebar filter. */
  get filterChips(): FilterChip[] {
    const chips: FilterChip[] = [];
    if (this.category) chips.push({ label: this.categoryRows().find((item) => item.id === this.category)?.name || 'Category not found', remove: () => { this.category = ''; } });
    if (this.companyId) chips.push({ label: this.companies().find((item) => item.id === this.companyId)?.name || 'Company not found', remove: () => { this.companyId = ''; } });
    if (this.location) chips.push({ label: this.location, remove: () => { this.location = ''; } });
    if (this.hasMaxPrice) chips.push({ label: '≤ ' + this.displayedMaxPrice + ' ' + this.currency.currency(), remove: () => { this.maxPrice = null; } });
    if (this.minRating !== null) chips.push({ label: '★ ' + this.minRating + '+', remove: () => { this.minRating = null; } });
    if (this.availableOn) chips.push({ label: this.availableOn, remove: () => { this.availableOn = ''; } });
    return chips;
  }
  get hasMaxPrice(): boolean {
    return this.maxPrice !== null && this.maxPrice !== undefined && String(this.maxPrice) !== '';
  }
  /** Filters already update live; Apply brings the results into view. */
  applyFilters(): void {
    document.querySelector('.result-count, .product-grid')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  get categories(): string[] {
    return [...new Set(this.products().map((product) => product.category))];
  }

  get filteredProducts(): Product[] {
    const results = this.products().filter((p) => (!this.category || p.categoryId === this.category)
      && (!this.companyId || p.companyId === this.companyId)
      && (!this.search.trim() || [p.name,p.description,p.company,p.category].some(v => String(v || '').toLowerCase().includes(this.search.trim().toLowerCase())))
      && (!this.offerType || p.offerType === this.offerType)
      && (!this.location || String(p.location || '').toLowerCase().includes(this.location.toLowerCase()))
      && (this.maxPrice === null || (p.offerType === 'rent' ? p.dailyRentalPrice : p.salePrice) <= this.maxPrice)
      && (this.minRating === null || (this.getRating(p) !== null && this.getRating(p)! >= this.minRating))
      && (!this.availableOn || ((!p.availabilityStart || p.availabilityStart <= this.availableOn) && (!p.availabilityEnd || p.availabilityEnd >= this.availableOn))));
    const price=(p:Product)=>p.offerType==='rent'?p.dailyRentalPrice:p.salePrice;
    if(this.sort==='price')return [...results].sort((a,b)=>price(a)-price(b));
    if(this.sort==='rating')return [...results].sort((a,b)=>(this.getRating(b)||0)-(this.getRating(a)||0));
    return results;
  }
}
