import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, catchError, of, throwError, timeout } from 'rxjs';

import { Order } from './order';
import { shopConfig } from './shop-config';

@Injectable({
  providedIn: 'root',
})
export class OrdersService {
  private readonly apiUrl = shopConfig.ordersUrl;

  constructor(private readonly http: HttpClient) {}

  createOrder(order: Omit<Order, 'id'>): Observable<Order> {
    return this.http.post<Order>(this.apiUrl, order).pipe(timeout(15000));
  }

  updateOrder(orderId: string, changes: Partial<Order>): Observable<Order> {
    return this.http
      .put<Order>(`${this.apiUrl}/${encodeURIComponent(orderId)}`, changes)
      .pipe(timeout(15000));
  }

  getOrdersByCompany(companyId: string): Observable<Order[]> {
    return this.getFilteredOrders({ companyId });
  }

  getCheckoutOrders(checkoutGroupId: string): Observable<Order[]> {
    return this.getFilteredOrders({ checkoutGroupId });
  }

  private getFilteredOrders(params: Record<string, string>): Observable<Order[]> {
    return this.http.get<Order[]>(this.apiUrl, { params }).pipe(
      timeout(15000),
      catchError((error: HttpErrorResponse) => {
        if (error.status === 404) {
          return of([]);
        }
        return throwError(() => error);
      }),
    );
  }

  getOrderById(orderId: string): Observable<Order | null> {
    const url = `${this.apiUrl}/${encodeURIComponent(orderId)}`;

    return this.http.get<Order>(url).pipe(
      timeout(15000),
      catchError((error: HttpErrorResponse) => {
        if (error.status === 404) {
          return of(null);
        }

        return throwError(() => error);
      }),
    );
  }

  getOrders(userId: string): Observable<Order[]> {
    return this.http
      .get<Order[]>(this.apiUrl, {
        params: {
          userId: userId,
        },
      })
      .pipe(
        timeout(15000),
        catchError((error: HttpErrorResponse) => {
          if (error.status === 404) {
            return of([]);
          }

          return throwError(() => error);
        }),
      );
  }
}
