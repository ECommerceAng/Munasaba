import { ActivatedRoute } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { Component, OnInit, inject, signal } from '@angular/core';
import { ProductService } from '../../data-access/product.service';
import { getAverageProductRating, MarketplaceCompany, MarketplaceService, Product, ProductCategory, ProductReview } from '../../data-access/marketplace.models';

@Component({ selector: 'app-advanced-search', standalone: false, templateUrl: './advanced-search.html' })
export class AdvancedSearchComponent implements OnInit {
  readonly auth = inject(AuthService);
  query = '';
  category = '';
  sort = 'newest';
  products = signal<Product[]>([]);
  reviews = signal<ProductReview[]>([]);
  services = signal<MarketplaceService[]>([]);
  companies = signal<MarketplaceCompany[]>([]);
  categories = signal<ProductCategory[]>([]);
  readonly error = signal('');
  constructor(private productService: ProductService, private route:ActivatedRoute) {}
  ngOnInit(): void {
    this.query=this.route.snapshot.queryParamMap.get('q') || '';
    this.productService.getProducts().subscribe({ next: (items) => this.products.set(items), error: () => this.error.set('Could not load products from MockAPI.') });
    this.productService.getCategories().subscribe({ next: (items) => this.categories.set(items.filter((item) => item.isActive !== false)), error: () => this.error.set('Could not load product categories from MockAPI.') });
    this.productService.getReviews().subscribe({ next: (items) => this.reviews.set(items), error: () => this.reviews.set([]) });
    this.productService.getServices().subscribe({ next: (items) => this.services.set(items), error: () => this.error.set('Could not load services. Check the MockAPI endpoint.') });
    this.productService.getCompanies().subscribe({ next: (items) => this.companies.set(items), error: () => this.error.set('Could not load companies. Check the MockAPI endpoint.') });
  }
  private matches(value: unknown): boolean { return String(value ?? '').toLowerCase().includes(this.query.trim().toLowerCase()); }
  getRating(product: Product): number | null { return getAverageProductRating(product.id, this.reviews(), product.rating); }
  getPrice(product: Product): number { return Number(product.offerType === 'rent' ? product.dailyRentalPrice : product.salePrice); }
  get filteredProducts(): Product[] {
    const results = this.products().filter((p) => (!this.category || p.categoryId === this.category || p.category === this.category) && (!this.query || [p.name, p.company, p.category, p.location, p.description].some((value) => this.matches(value))));
    if (this.sort === 'price') return results.sort((a, b) => this.getPrice(a) - this.getPrice(b));
    if (this.sort === 'rating') return results.sort((a, b) => (this.getRating(b) || 0) - (this.getRating(a) || 0));
    return results;
  }
  get filteredServices(): MarketplaceService[] { return this.services().filter((s) => (!this.category || s.category === this.category) && (!this.query || [s.name, s.company, s.category, s.location, s.description].some((value) => this.matches(value)))); }
  get filteredCompanies(): MarketplaceCompany[] { return this.companies().filter((c) => (!this.query || [c.name, c.category, c.location, c.description].some((value) => this.matches(value)))); }
}
