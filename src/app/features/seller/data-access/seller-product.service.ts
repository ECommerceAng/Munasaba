import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { map, Observable, throwError } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { hasProductName, hasWholeProductQuantities, newestProducts, normalizeProductQuantities, Product } from '../../marketplace/data-access/marketplace.models';

@Injectable({ providedIn: 'root' })
export class SellerProductService {
  private readonly url = environment.apiUrls.products;
  constructor(private http: HttpClient) {}
  getProducts(): Observable<Product[]> { return this.http.get<Product[]>(this.url).pipe(map((products) => newestProducts(products.map(normalizeProductQuantities)))); }
  getProduct(id: string): Observable<Product> { return this.http.get<Product>(`${this.url}/${id}`).pipe(map(normalizeProductQuantities)); }
  addProduct(product: Product): Observable<Product> {
    if (!hasProductName(product)) return throwError(() => new Error('Product name is required.'));
    if (!hasWholeProductQuantities(product)) return throwError(() => new Error('Quantities must be whole non-negative numbers.'));
    return this.http.post<Product>(this.url, { ...normalizeProductQuantities(product), createdAt: new Date().toISOString() });
  }
  updateProduct(id: string, product: Product): Observable<Product> {
    if (!hasProductName(product)) return throwError(() => new Error('Product name is required.'));
    if (!hasWholeProductQuantities(product)) return throwError(() => new Error('Quantities must be whole non-negative numbers.'));
    return this.http.put<Product>(`${this.url}/${id}`, normalizeProductQuantities(product));
  }
  deleteProduct(id: string): Observable<void> { return this.http.delete<void>(`${this.url}/${id}`); }
}
