import { newestFirst } from '@core/models/newest-first';
import { AuthService } from '@core/auth/auth.service';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, switchMap, from, catchError, of, throwError } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ProductReview } from '../../marketplace/data-access/marketplace.models';

@Injectable({ providedIn: 'root' })
export class ReviewService {
  private auth = inject(AuthService);
  private readonly url = environment.apiUrls.reviews;
  constructor(private http: HttpClient) {}
  getReviews(): Observable<ProductReview[]> { return from(this.auth.ready).pipe(switchMap(() => {const user = this.auth.requireAccount(['customer']); return this.http.get<ProductReview[]>(this.url,{params:{userId:user.id}}).pipe(map(reviews => newestFirst(reviews.filter(r => (r.userId || r.customerId) === user.id && r.status !== 'hidden'))),catchError((e: HttpErrorResponse) => e.status === 404 ? of([]) : throwError(() => e)));})); }
  updateReview(id: string, review: ProductReview): Observable<ProductReview> { return this.owned(id).pipe(switchMap(current => this.http.put<ProductReview>(`${this.url}/${id}`, {...current, comment:review.comment.trim()}))); }
  deleteReview(id: string): Observable<void> { return this.owned(id).pipe(switchMap(() => this.http.put<void>(`${this.url}/${id}`, {status:'hidden'}))); }
  private owned(id: string) {
    return from(this.auth.ready).pipe(switchMap(() => {const userId = this.auth.requireAccount(['customer']).id; return this.http.get<ProductReview>(`${this.url}/${id}`).pipe(map(review => {
      if ((review.userId || review.customerId) !== userId) throw new Error('This review does not belong to your account.');
      return review;
    }));}));
  }
}
