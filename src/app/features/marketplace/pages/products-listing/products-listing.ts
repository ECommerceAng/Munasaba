import { Component, OnInit, signal } from '@angular/core';
import { ProductService } from '../../data-access/product.service';
import { getAverageProductRating, getProductImage, Product, ProductReview } from '../../data-access/marketplace.models';

@Component({ selector: 'app-products-listing', standalone: false, templateUrl: './products-listing.html' })
export class ProductsListingComponent implements OnInit {
  products = signal<Product[]>([]);
  reviews = signal<ProductReview[]>([]);
  category = '';
  offerType = '';
  location = '';
  maxPrice: number | null = null;
  minRating: number | null = null;
  availableOn = '';
  loading = true;
  error = '';

  constructor(private productService: ProductService) {}
  getImage(product: Product): string { return getProductImage(product); }
  getRating(product: Product): number | null { return getAverageProductRating(product.id, this.reviews(), product.rating); }
  ngOnInit(): void {
    this.productService.getProducts().subscribe({
      next: (products) => { this.products.set(products); this.loading = false; },
      error: () => { this.error = 'Could not load products. Check the MockAPI endpoint.'; this.loading = false; },
    });
    this.productService.getReviews().subscribe({
      next: (reviews) => this.reviews.set(reviews),
      error: () => this.reviews.set([]),
    });
  }
  get categories(): string[] {
    return [...new Set(this.products().map((product) => product.category))];
  }

  get filteredProducts(): Product[] {
    return this.products().filter((p) => (!this.category || p.category === this.category)
      && (!this.offerType || p.offerType === this.offerType)
      && (!this.location || p.location.toLowerCase().includes(this.location.toLowerCase()))
      && (this.maxPrice === null || (p.offerType === 'rent' ? p.dailyRentalPrice : p.salePrice) <= this.maxPrice)
      && (this.minRating === null || (this.getRating(p) !== null && this.getRating(p)! >= this.minRating))
      && (!this.availableOn || ((!p.availabilityStart || p.availabilityStart <= this.availableOn) && (!p.availabilityEnd || p.availabilityEnd >= this.availableOn))));
  }
}
