import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { map, Observable, throwError } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { hasProductName, hasWholeProductQuantities, newestProducts, normalizeProductQuantities, MarketplaceCompany, MarketplaceService, Product, ProductCategory, ProductReview, WishlistItem } from './marketplace.models';

@Injectable({ providedIn: 'root' })
export class ProductService {
  private readonly productsUrl = environment.apiUrls.products;
  private readonly reviewsUrl = environment.apiUrls.reviews;
  private readonly wishlistUrl = environment.apiUrls.wishlist;
  private readonly servicesUrl = environment.apiUrls.services;
  private readonly companiesUrl = environment.apiUrls.companies;
  private readonly categoriesUrl = environment.apiUrls.categories;

  constructor(private http: HttpClient) { }

  getProducts(): Observable<Product[]> { 
    return this.http.get<Product[]>(this.productsUrl).pipe(map((products) => newestProducts(products.filter(hasProductName).map(normalizeProductQuantities))));
  }
  getProduct(id: string): Observable<Product> { return this.http.get<Product>(`${this.productsUrl}/${id}`).pipe(map(normalizeProductQuantities)); }
  addProduct(product: Product): Observable<Product> {
    if (!hasProductName(product)) return throwError(() => new Error('Product name is required.'));
    if (!hasWholeProductQuantities(product)) return throwError(() => new Error('Quantities must be whole non-negative numbers.'));
    return this.http.post<Product>(this.productsUrl, { ...normalizeProductQuantities(product), createdAt: new Date().toISOString() });
  }
  updateProduct(id: string, product: Product): Observable<Product> {
    if (!hasProductName(product)) return throwError(() => new Error('Product name is required.'));
    if (!hasWholeProductQuantities(product)) return throwError(() => new Error('Quantities must be whole non-negative numbers.'));
    return this.http.put<Product>(`${this.productsUrl}/${id}`, normalizeProductQuantities(product));
  }
  deleteProduct(id: string): Observable<void> { return this.http.delete<void>(`${this.productsUrl}/${id}`); }
  getReviews(): Observable<ProductReview[]> { return this.http.get<ProductReview[]>(this.reviewsUrl); }
  addReview(review: ProductReview): Observable<ProductReview> { return this.http.post<ProductReview>(this.reviewsUrl, review); }
  updateReview(id: string, review: ProductReview): Observable<ProductReview> { return this.http.put<ProductReview>(`${this.reviewsUrl}/${id}`, review); }
  deleteReview(id: string): Observable<void> { return this.http.delete<void>(`${this.reviewsUrl}/${id}`); }
  getWishlist(): Observable<WishlistItem[]> { return this.http.get<WishlistItem[]>(this.wishlistUrl); }
  getServices(): Observable<MarketplaceService[]> { return this.http.get<MarketplaceService[]>(this.servicesUrl); }
  getCompanies(): Observable<MarketplaceCompany[]> { return this.http.get<MarketplaceCompany[]>(this.companiesUrl); }
  getCategories(): Observable<ProductCategory[]> { return this.http.get<ProductCategory[]>(this.categoriesUrl); }
  addToWishlist(item: WishlistItem): Observable<WishlistItem> { return this.http.post<WishlistItem>(this.wishlistUrl, item); }
  removeWishlistItem(id: string): Observable<void> { return this.http.delete<void>(`${this.wishlistUrl}/${id}`); }
}
