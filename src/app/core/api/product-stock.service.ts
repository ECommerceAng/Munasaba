import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { forkJoin, map, catchError, of, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { SalesOrder, orderUnits } from '../models/order.model';
import {
  normalizeProductQuantities,
  Product,
} from '../../features/marketplace/data-access/marketplace.models';

@Injectable({ providedIn: 'root' })
export class ProductStockService {
  private http = inject(HttpClient);
  view(products: Product[], tolerateFailure = false) {
    return forkJoin({
      orders: this.http.get<SalesOrder[]>(environment.apiUrls.orders),
      rentals: this.http.get<
        { rentalStatus: string; items: { productId: string; quantity: number }[] }[]
      >(environment.apiUrls.rentals),
    }).pipe(
      map(({ orders, rentals }) =>
        products.map((product) =>
          normalizeProductQuantities({
            ...product, stockVerified: true,
            // Rented units come from actual deliveries; future reservations are checked by rental dates.
            rentedQuantity: rentals
              .filter((r) => r.rentalStatus === 'delivered' && Array.isArray(r.items))
              .reduce(
                (sum, r) =>
                  sum +
                  r.items
                    .filter(
                      (i) =>
                        i.productId === product.id &&
                        Number.isSafeInteger(i.quantity) &&
                        i.quantity > 0,
                    )
                    .reduce((n, i) => n + i.quantity, 0),
                0,
              ),
            reservedQuantity: orderUnits(orders, product.id || ''),
          }),
        ),
      ),
      catchError(error => tolerateFailure ? of(products.map(p => ({...normalizeProductQuantities(p), quantity:0, stockVerified:false}))) : throwError(() => error)),
    );
  }
}
