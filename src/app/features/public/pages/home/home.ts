import { Component, inject, OnInit, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { CompaniesApiService } from '@core/api/companies-api.service';
import { Company } from '@core/models/user.model';
import { ProductService } from '../../../marketplace/data-access/product.service';
import {
  Product,
  ProductReview,
  getProductImage,
  getAverageProductRating,
} from '../../../marketplace/data-access/marketplace.models';
import { MemberFiveDataService } from '../../../services/data-access/member-five-data.service';
import { Offering } from '../../../services/data-access/offering.model';
@Component({
  selector: 'app-home',
  standalone: false,
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home implements OnInit {
  readonly auth = inject(AuthService);
  private catalog = inject(ProductService);
  private companyApi = inject(CompaniesApiService);
  private serviceApi = inject(MemberFiveDataService);
  private router = inject(Router);
  products = signal<Product[]>([]);
  offerings = signal<Offering[]>([]);
  companies = signal<Company[]>([]);
  reviews = signal<ProductReview[]>([]);
  loading = signal(true);
  notice = signal('');
  search = '';
  readonly categories = [
    {
      label: 'Equipment',
      detail: 'For every kind of gathering',
      path: '/marketplace/products',
      symbol: '♧',
    },
    { label: 'Venues', detail: 'Find your perfect setting', path: '/venues', symbol: '⌂' },
    { label: 'Services', detail: 'Meet the right professionals', path: '/services', symbol: '✧' },
    { label: 'Catering', detail: 'Something for every guest', path: '/catering', symbol: '♨' },
    { label: 'Packages', detail: 'Thoughtful event collections', path: '/packages', symbol: '▦' },
    {
      label: 'Rentals',
      detail: 'More possibilities, less ownership',
      path: '/rentals',
      symbol: '♧',
    },
  ];
  async ngOnInit() {
    const results = await Promise.allSettled([
      firstValueFrom(this.catalog.getProducts()),
      this.serviceApi.getOfferings(),
      firstValueFrom(this.companyApi.getApproved()),
      firstValueFrom(this.catalog.getReviews()),
    ]);
    const [products, services, companies, reviews] = results;
    if (products.status === 'fulfilled') this.products.set(products.value);
    if (services.status === 'fulfilled') this.offerings.set(services.value);
    if (companies.status === 'fulfilled') this.companies.set(companies.value);
    if (reviews.status === 'fulfilled')
      this.reviews.set(
        reviews.value.filter(
          (r) =>
            r.targetType === 'product' &&
            r.type !== 'reply' &&
            (!r.status || r.status === 'visible') &&
            Number(r.rating) >= 1 &&
            Number(r.rating) <= 5 &&
            r.comment?.trim(),
        ),
      );
    if (results.some((r) => r.status === 'rejected'))
      this.notice.set(
        'Some collections could not be loaded. You can still browse the available sections.',
      );
    this.loading.set(false);
  }
  get sales() {
    return this.products()
      .filter((p) => p.offerType === 'sale')
      .slice(0, 4);
  }
  get rentals() {
    return this.products()
      .filter((p) => p.offerType === 'rent')
      .slice(0, 4);
  }
  kind(type: string) {
    return this.offerings()
      .filter((s) => s.kind === type)
      .slice(0, 3);
  }
  image = getProductImage;
  rating = getAverageProductRating;
  get startPath() {
    return !this.auth.isLoggedIn()
      ? '/account/register'
      : this.auth.canUseCustomerFeatures()
        ? '/events/new'
        : this.auth.isAdmin()
          ? '/admin'
          : '/seller/home';
  }
  find() {
    if (this.search.trim())
      void this.router.navigate(['/marketplace/search'], {
        queryParams: { q: this.search.trim() },
      });
  }
}
