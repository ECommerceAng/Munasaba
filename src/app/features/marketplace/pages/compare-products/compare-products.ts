import { AuthService } from '@core/auth/auth.service';
import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { ProductService } from '../../data-access/product.service';
import { getAverageProductRating, MarketplaceCompany, Product, ProductCategory, ProductReview } from '../../data-access/marketplace.models';

@Component({ selector: 'app-compare-products', standalone: false, templateUrl: './compare-products.html', styleUrl: './compare-products.scss' })
export class CompareProductsComponent implements OnInit {
  readonly auth = inject(AuthService);
  allProducts = signal<Product[]>([]);
  companies = signal<MarketplaceCompany[]>([]);
  categories = signal<ProductCategory[]>([]);
  reviews = signal<ProductReview[]>([]);
  selectedIds = signal<Set<string>>(new Set<string>());
  loading = signal(true);
  error = signal('');
  search = '';
  companyId = '';
  categoryId = '';
  offerType = '';

  constructor(private route: ActivatedRoute, private productService: ProductService) {}

  ngOnInit(): void {
    const ids = (this.route.snapshot.queryParamMap.get('ids') || '').split(',').filter(Boolean);
    this.selectedIds.set(new Set(ids));

    this.productService.getProducts().subscribe({
      next: (products) => {
        this.allProducts.set(products);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Could not load products. Check the MockAPI endpoint.');
        this.loading.set(false);
      },
    });

    this.productService.getCompanies().subscribe({
      next: (companies) => this.companies.set(companies),
      error: () => this.companies.set([]),
    });

    this.productService.getCategories().subscribe({
      next: (categories) => this.categories.set(categories),
      error: () => this.categories.set([]),
    });

    this.productService.getReviews().subscribe({
      next: (reviews) => this.reviews.set(reviews),
      error: () => this.reviews.set([]),
    });
  }

  get products(): Product[] {
    const selected = this.selectedIds();
    return this.allProducts().filter((product) => !!product.id && selected.has(product.id));
  }

  get filteredProducts(): Product[] {
    const search = this.search.trim().toLowerCase();
    return this.allProducts().filter((product) => {
      const matchesSearch = !search || [product.name, product.description, product.location,
        this.companyName(product), this.categoryName(product)]
        .some((value) => String(value ?? '').toLowerCase().includes(search));
      return matchesSearch
        && (!this.companyId || product.companyId === this.companyId)
        && (!this.categoryId || product.categoryId === this.categoryId)
        && (!this.offerType || product.offerType === this.offerType);
    });
  }

  get comparisonIds(): string { return this.products.map(p=>p.id).join(','); }
  clearFilters(): void {
    this.search = '';
    this.companyId = '';
    this.categoryId = '';
    this.offerType = '';
  }

  companyName(product: Product): string {
    return product.company || this.companies().find((company) => company.id === product.companyId)?.name || 'Company not found';
  }

  categoryName(product: Product): string {
    return product.category || this.categories().find((category) => category.id === product.categoryId)?.name || 'Category not found';
  }

  productRating(product: Product): number | null {
    return getAverageProductRating(product.id, this.reviews(), product.rating);
  }

  toggle(id: string | undefined, checked: boolean): void {
    if (!id) return;
    this.selectedIds.update((currentIds) => {
      const nextIds = new Set(currentIds);
      if (checked) nextIds.add(id);
      else nextIds.delete(id);
      return nextIds;
    });
  }
}
