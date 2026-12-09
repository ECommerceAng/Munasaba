import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, switchMap, throwError, timeout } from 'rxjs';
import { environment } from '../../../../environments/environment';

export interface AdminCategory {
  id: string;
  name: string;
  nameAr: string;
  slug: string;
  description: string;
  type: string;
  parentId: string | null;
  image: string;
  icon: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
}
export type CategoryChanges = Pick<AdminCategory, 'name' | 'nameAr' | 'slug' | 'description' | 'type' | 'isActive' | 'sortOrder'>;

function records(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.some((entry) => !entry || typeof entry !== 'object' || Array.isArray(entry))) {
    throw new Error('Category usage could not be verified. Deletion is blocked.');
  }
  return value;
}

function id(value: unknown): string {
  if (!['string', 'number'].includes(typeof value) || !String(value).trim() || /invalid faker method/i.test(String(value))) {
    throw new Error('Category usage contains invalid IDs. Deletion is blocked.');
  }
  return String(value);
}

@Injectable({ providedIn: 'root' })
export class AdminCategoriesService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.api.admin}/categories`;

  list(): Observable<AdminCategory[]> {
    return this.http.get<AdminCategory[]>(this.url).pipe(timeout(20000), map((categories) => {
      records(categories); return categories;
    }));
  }
  create(changes: CategoryChanges): Observable<AdminCategory> {
    return this.http.post<AdminCategory>(this.url, { ...changes, parentId: null, image: '', icon: '', createdAt: new Date().toISOString() }).pipe(timeout(20000));
  }
  update(categoryId: string, changes: CategoryChanges): Observable<AdminCategory> {
    return this.http.put<AdminCategory>(`${this.url}/${encodeURIComponent(categoryId)}`, changes).pipe(timeout(20000));
  }

  /** Do not remove categories that would orphan listings or transaction history. */
  removeIfUnused(categoryId: string): Observable<AdminCategory> {
    const api = environment.api;
    return forkJoin({
      categories: this.http.get<unknown>(this.url),
      products: this.http.get<unknown>(`${api.marketplace}/products`),
      services: this.http.get<unknown>(`${api.services}/services`),
      orders: this.http.get<unknown>(`${api.checkout}/orders`),
      rentals: this.http.get<unknown>(`${api.rentals}/rentals`),
    }).pipe(timeout(20000), switchMap((data) => {
      const categories = records(data.categories);
      const category = categories.find((entry) => id(entry['id']) === categoryId);
      if (!category || !['product', 'service'].includes(String(category['type']))) {
        return throwError(() => new Error('The product or service category could not be verified. Deletion is blocked.'));
      }
      if (categories.some((entry) => entry['parentId'] !== null && entry['parentId'] !== undefined && String(entry['parentId']) === categoryId)) {
        return throwError(() => new Error('This category has child categories and cannot be deleted.'));
      }
      const products = records(data.products);
      const services = records(data.services);
      const productCategories = new Map(products.map((entry) => [id(entry['id']), id(entry['categoryId'])]));
      const serviceCategories = services.map((entry) => id(entry['categoryId']));
      let transactionReference = false;
      for (const transaction of [...records(data.orders), ...records(data.rentals)]) {
        for (const item of records(transaction['items'])) {
          const productId = id(item['productId']);
          const snapshotCategory = item['categoryId'] === undefined || item['categoryId'] === null ? undefined : id(item['categoryId']);
          if (!productCategories.has(productId) && snapshotCategory === undefined) {
            throw new Error('A transaction refers to a missing product without category history. Deletion is blocked.');
          }
          if (snapshotCategory === categoryId || productCategories.get(productId) === categoryId) transactionReference = true;
        }
      }
      if (transactionReference) {
        return throwError(() => new Error('This category is referenced by a customer order or rental and cannot be deleted.'));
      }
      if ([...productCategories.values(), ...serviceCategories].includes(categoryId)) {
        return throwError(() => new Error('This category is assigned to products or services and cannot be deleted. You can deactivate it instead.'));
      }
      return this.http.delete<AdminCategory>(`${this.url}/${encodeURIComponent(categoryId)}`).pipe(timeout(20000));
    }));
  }
}
