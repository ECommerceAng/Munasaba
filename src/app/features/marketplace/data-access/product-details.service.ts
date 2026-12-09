import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { AvailabilityBlock, PurchaseOrder, RentalRecord } from './product-details.models';

@Injectable({ providedIn: 'root' })
export class ProductDetailsService {
  constructor(private http: HttpClient) {}
  getRentals(): Observable<RentalRecord[]> { return this.http.get<RentalRecord[]>(environment.apiUrls.rentals); }
  getAvailability(): Observable<AvailabilityBlock[]> { return this.http.get<AvailabilityBlock[]>(environment.apiUrls.availability); }
  purchase(order: PurchaseOrder): Observable<PurchaseOrder> {
    return this.http.post<PurchaseOrder>(environment.apiUrls.orders, order);
  }
}
