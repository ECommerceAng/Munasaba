import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ProductReview } from '../../marketplace/data-access/marketplace.models';

@Injectable({ providedIn: 'root' })
export class ReviewService {
  private readonly url = environment.apiUrls.reviews;
  constructor(private http: HttpClient) {}
  getReviews(): Observable<ProductReview[]> { return this.http.get<ProductReview[]>(this.url); }
  updateReview(id: string, review: ProductReview): Observable<ProductReview> { return this.http.put<ProductReview>(`${this.url}/${id}`, review); }
  deleteReview(id: string): Observable<void> { return this.http.delete<void>(`${this.url}/${id}`); }
}
