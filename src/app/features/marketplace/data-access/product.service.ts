import { newestFirst } from '@core/models/newest-first';
import { publicSpecifications } from './marketplace.models';
import { ReviewService } from '../../account/data-access/review.service';
import { ApiService } from '../../services/data-access/member-five-api.contract';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { map, Observable, throwError, forkJoin, switchMap, of, from, catchError } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { hasProductName, newestProducts, MarketplaceCompany, MarketplaceService, Product, ProductCategory, ProductReview, WishlistItem } from './marketplace.models';

import { CompaniesApiService } from '@core/api/companies-api.service';
import { ProductStockService } from '@core/api/product-stock.service';
import { AuthService } from '@core/auth/auth.service';

@Injectable({ providedIn: 'root' })
export class ProductService {
  private readonly productsUrl = environment.apiUrls.products;
  private readonly reviewsUrl = environment.apiUrls.reviews;
  private readonly wishlistUrl = environment.apiUrls.wishlist;
  private readonly servicesUrl = environment.apiUrls.services;
  private readonly companiesUrl = environment.apiUrls.companies;
  private readonly categoriesUrl = environment.apiUrls.categories;

  constructor(private http: HttpClient, private companies: CompaniesApiService, private stock: ProductStockService, private auth: AuthService, private myReviews: ReviewService) { }

  getProducts(): Observable<Product[]> {
    return forkJoin({ products: this.http.get<Product[]>(this.productsUrl), companies: this.companies.getApproved(), categories: this.getCategories().pipe(catchError(() => of([] as ProductCategory[]))) }).pipe(
      switchMap(({ products, companies, categories }) => this.stock.view(products.filter(p => hasProductName(p) && p.status === 'active' &&
        ['sale', 'rent'].includes(p.offerType) && companies.some(c => c.id === p.companyId)).map(p => ({...p, company: companies.find(c => c.id === p.companyId)!.name, category: categories.find(c => c.id === p.categoryId)?.name || p.category, specifications: publicSpecifications(p.specifications)})), true)), map(newestProducts));
  }
  getProduct(id: string): Observable<Product> {
    return this.getProducts().pipe(map(products => {
      const product = products.find(p => p.id === id);
      if (!product) throw new Error('Product is not available.');
      return product;
    }));
  }
  getReviews(): Observable<ProductReview[]> { return this.http.get<ProductReview[]>(this.reviewsUrl).pipe(map(newestFirst)); }
  addReview(review: ProductReview): Observable<ProductReview> {
    return from(this.auth.ready).pipe(switchMap(() => {
      const user = this.auth.requireAccount(['customer','equipmentOwner']);
      if (user.role !== 'customer' && review.type !== 'reply') return throwError(() => new Error('Only customers can rate a product.'));
      const access = user.role === 'equipmentOwner' ? this.companies.getByOwner(user.id) : of(null);
      return access.pipe(switchMap(company => this.getProduct(review.targetId || review.productId || '').pipe(switchMap(product => {
        if (user.role === 'equipmentOwner' && (!company || company.status !== 'approved' || company.id !== product.companyId)) return throwError(() => new Error('Reply only to reviews of your company’s products.'));
        return this.http.post<ProductReview>(this.reviewsUrl,{...review,userId:user.id,customerId:user.id,customerName:user.fullName,companyId:product.companyId});
      }))));
    }));
  }
  updateReview(id: string, review: ProductReview): Observable<ProductReview> { return this.myReviews.updateReview(id,review); }
  deleteReview(id: string): Observable<void> { return this.myReviews.deleteReview(id); }
  reactToReview(id: string): Observable<ProductReview> {
    return from(this.auth.ready).pipe(switchMap(() => {
      const userId = this.auth.requireAccount(['customer','equipmentOwner','serviceProvider']).id;
      return this.http.get<ProductReview>(`${this.reviewsUrl}/${id}`).pipe(switchMap(review => {
        if (review.status && review.status !== 'visible') return throwError(() => new Error('This review is unavailable.'));
        const current = Array.isArray(review.likedBy) ? review.likedBy : [];
        const likedBy = current.includes(userId) ? current.filter(id => id !== userId) : [...current,userId];
        return this.http.put<ProductReview>(`${this.reviewsUrl}/${id}`,{likedBy,likes:likedBy.length});
      }));
    }));
  }
  getWishlist(): Observable<WishlistItem[]> {
    return from(this.auth.ready).pipe(switchMap(() => {
      const userId = this.auth.requireAccount(['customer']).id;
      return this.http.get<WishlistItem[]>(this.wishlistUrl,{params:{customerId:userId}}).pipe(map(items => newestFirst(items.filter(i => i.customerId === userId))),catchError((e: HttpErrorResponse) => e.status === 404 ? of([]) : throwError(() => e)));
    }));
  }
  getServices(): Observable<MarketplaceService[]> { return forkJoin({services: this.http.get<ApiService[]>(this.servicesUrl), companies: this.companies.getApproved(), categories: this.getCategories()}).pipe(map(({services,companies,categories}) => services.filter(s => ['service','venue','catering'].includes(s.type) && s.status === 'active' && companies.some(c => c.id === s.companyId)).map(s => ({id:s.id, createdAt:s.createdAt, companyId:s.companyId, categoryId:s.categoryId, pricingType:s.pricingType, name:s.name, company: companies.find(c => c.id === s.companyId)!.name, category: categories.find(c => c.id === s.categoryId)?.name || '', location: s.location?.city || '', description: s.description, price: s.price, type: s.type})))); }
  getCompanies(): Observable<MarketplaceCompany[]> { return this.companies.getApproved().pipe(map(items => items.map(c => ({id: c.id, createdAt:c.createdAt, name: c.name, category: c.businessType, description: c.description, location: [c.location?.city,c.location?.address].filter(Boolean).join(', ')})))); }
  getCategories(): Observable<ProductCategory[]> { return this.http.get<ProductCategory[]>(this.categoriesUrl).pipe(map(items => items.filter(c => c.isActive !== false))); }
  addToWishlist(item: WishlistItem): Observable<WishlistItem> {
    const user = this.auth.requireAccount(['customer']);
    return this.getWishlist().pipe(switchMap(items => {
      const existing = items.find(i => i.productId === item.productId);
      return existing ? of(existing) : this.http.post<WishlistItem>(this.wishlistUrl, { ...item, customerId: user.id });
    })); }
  removeWishlistItem(id: string): Observable<void> {
    return this.getWishlist().pipe(switchMap(items => items.some(i => i.id === id) ? this.http.delete<void>(`${this.wishlistUrl}/${id}`) : throwError(() => new Error('This wishlist item does not belong to your account.'))));
  }
}
