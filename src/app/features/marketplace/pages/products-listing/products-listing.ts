import { AuthService } from '@core/auth/auth.service';
import { ActivatedRoute, Router } from '@angular/router';
import { Component, OnInit, inject, signal } from '@angular/core';
import { ProductService } from '../../data-access/product.service';
import { getAverageProductRating, getProductImage, Product, ProductReview, ProductCategory, MarketplaceCompany } from '../../data-access/marketplace.models';

@Component({ selector: 'app-products-listing', standalone: false, templateUrl: './products-listing.html' })
export class ProductsListingComponent implements OnInit {
  readonly auth = inject(AuthService);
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
