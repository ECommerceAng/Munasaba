import { newestFirst } from '@core/models/newest-first';
import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, catchError, of, throwError } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { ProductReview } from '../../marketplace/data-access/marketplace.models';
import { environment } from '../../../../environments/environment';
import { MemberFiveApiService } from './member-five-api.service';
import { MemberFiveDataService } from './member-five-data.service';
@Injectable({ providedIn: 'root' })
export class ServiceReviewsService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private api = inject(MemberFiveApiService);
  private services = inject(MemberFiveDataService);
  private url = environment.apiUrls.reviews;
  async list(id: string) {
    const reviews = await firstValueFrom(
      this.http
        .get<ProductReview[]>(this.url, { params: { targetType: 'service', targetId: id } })
        .pipe(catchError((e) => (e.status === 404 ? of([]) : throwError(() => e)))),
    );
    return newestFirst(reviews.filter(
      (r) =>
        r.targetType === 'service' &&
        r.targetId === id &&
        r.type !== 'reply' &&
        (!r.status || r.status === 'visible') &&
        Number(r.rating) >= 1 &&
        Number(r.rating) <= 5,
    ));
  }
  async save(id: string, rating: number, comment: string) {
    await this.auth.ready;
    const actor = this.auth.requireAccount(['customer']);
    if (
      !Number.isInteger(rating) ||
      rating < 1 ||
      rating > 5 ||
      !comment.trim() ||
      comment.trim().length > 2000
    )
      throw new Error('Write your experience and select a rating from 1 to 5.');
    const [service, bookings, reviews] = await Promise.all([
      this.services.getOffering(id),
      firstValueFrom(this.api.listBookings({ userId: actor.id })),
      this.list(id),
    ]);
    if (
      !bookings.some((b) => b.userId === actor.id && b.serviceId === id && b.status === 'completed')
    )
      throw new Error('You can review this offering after your booking is completed.');
    if (this.auth.requireAccount(['customer']).id !== actor.id)
      throw new Error('The account changed. Please try again.');
    const existing = reviews.find((r) => r.userId === actor.id);
    const body: ProductReview = {
      userId: actor.id,
      customerId: actor.id,
      customerName: actor.fullName,
      companyId: service.companyId,
      targetType: 'service',
      targetId: id,
      targetName: service.title,
      type: 'review',
      parentId: null,
      likedBy: existing?.likedBy || [],
      likes: existing?.likedBy?.length || 0,
      rating,
      comment: comment.trim(),
      date: new Date().toISOString(),
      createdAt: existing?.createdAt || new Date().toISOString(),
      status: 'visible',
    };
    return firstValueFrom(
      existing?.id
        ? this.http.put<ProductReview>(this.url + '/' + encodeURIComponent(existing.id), body)
        : this.http.post<ProductReview>(this.url, body),
    );
  }
}
