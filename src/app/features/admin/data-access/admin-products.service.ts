import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, switchMap, throwError, timeout } from 'rxjs';
import { environment } from '../../../../environments/environment';

export interface AdminProduct {
  id: string;
  companyId: string;
  categoryId: string;
  name: string;
  description: string;
  offerType: 'sale' | 'rent' | 'both';
  salePrice: number;
  dailyRentalPrice: number;
  weeklyRentalPrice: number;
  totalQuantity: number;
  soldQuantity: number;
  status: string;
  imageUrl?: string;
  images?: string | string[];
  condition: string;
  location: unknown;
  specifications: unknown;
  rentalTerms: unknown;
  securityDeposit: number;
  deliveryFee: number;
  createdAt: string;
}

export type ProductChanges = Pick<AdminProduct, 'name' | 'description' | 'salePrice' | 'dailyRentalPrice' | 'weeklyRentalPrice' | 'totalQuantity' | 'status'>;

/** Reject unreadable transaction data instead of treating it as no references. */
export function hasProductReference(records: unknown, id: string): boolean {
  if (!Array.isArray(records)) throw new Error('Transaction data could not be verified. Deletion is blocked.');
  let found = false;
  for (const record of records) {
    if (!record || !Array.isArray(record.items)) throw new Error('Transaction items could not be verified. Deletion is blocked.');
    for (const item of record.items) {
      if (!item || !['string', 'number'].includes(typeof item.productId) || String(item.productId).trim() === '') {
        throw new Error('Transaction product IDs could not be verified. Deletion is blocked.');
      }
      if (String(item.productId) === id) found = true;
    }
  }
  return found;
}

@Injectable({ providedIn: 'root' })
export class AdminProductsService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.api.marketplace}/products`;

  list(): Observable<AdminProduct[]> {
    return this.http.get<AdminProduct[]>(this.url).pipe(timeout(20000), map((products) => {
      if (!Array.isArray(products)) throw new Error('Invalid product list');
      return products;
    }));
  }

  update(id: string, changes: ProductChanges): Observable<AdminProduct> {
    return this.http.put<AdminProduct>(`${this.url}/${encodeURIComponent(id)}`, changes).pipe(timeout(20000));
  }

  /** Every deletion rechecks all transactions, without filtering out historical statuses. */
  removeIfUnused(id: string): Observable<AdminProduct> {
    const target = `${this.url}/${encodeURIComponent(id)}`;
    return forkJoin({
      product: this.http.get<AdminProduct>(target),
      orders: this.http.get<unknown>(`${environment.api.checkout}/orders`),
      rentals: this.http.get<unknown>(`${environment.api.rentals}/rentals`),
    }).pipe(timeout(20000), switchMap(({ product, orders, rentals }) => {
      const ordered = hasProductReference(orders, id);
      const rented = hasProductReference(rentals, id);
      if (ordered || rented || Number(product.soldQuantity) > 0) {
        return throwError(() => new Error('This product has orders, rentals, or recorded sales and cannot be deleted. You can make the listing inactive instead.'));
      }
      if (String(product.id) !== id || product.soldQuantity === null || product.soldQuantity === undefined ||
        String(product.soldQuantity).trim() === '' || !Number.isFinite(Number(product.soldQuantity)) || Number(product.soldQuantity) < 0) {
        return throwError(() => new Error('Product sales history could not be verified. Deletion is blocked.'));
      }
      return this.http.delete<AdminProduct>(target).pipe(timeout(20000));
    }));
  }
}
