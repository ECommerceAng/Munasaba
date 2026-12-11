import { AuthService } from '@core/auth/auth.service';
import { Component, OnInit, inject, signal } from '@angular/core';
import { ProductReview } from '../../../marketplace/data-access/marketplace.models';
import { ReviewService } from '../../data-access/review.service';
import { ConfirmationService } from '@shared/components/confirmation-dialog/confirmation.service';

@Component({ selector: 'app-my-reviews', standalone: false, templateUrl: './my-reviews.html' })
export class MyReviewsComponent implements OnInit {
  private readonly confirmation = inject(ConfirmationService);
  reviews = signal<ProductReview[]>([]);
  editingId = '';
  draft = '';
  message = signal('');
  constructor(private reviewService: ReviewService, private auth: AuthService) {}
  async ngOnInit(): Promise<void> {
    await this.auth.ready;
    this.reviewService.getReviews().subscribe({ next: (reviews) => this.reviews.set(reviews.filter((r) => (r.userId || r.customerId) === this.auth.profile()?.id)), error: () => this.message.set('Could not load reviews.') });
  }
  edit(review: ProductReview): void { this.editingId = review.id || ''; this.draft = review.comment; }
  save(review: ProductReview): void {
    if (!review.id || !this.draft.trim()) return;
    const updated = { ...review, comment: this.draft.trim() };
    this.reviewService.updateReview(review.id, updated).subscribe({ next: (saved) => { this.reviews.update(items => items.map((item) => item.id === saved.id ? saved : item)); this.editingId = ''; this.message.set('Review updated.'); }, error: () => this.message.set('Could not update review.') });
  }
  async remove(review: ProductReview): Promise<void> {
    if (!review.id) return;
    if (!(await this.confirmation.confirm({ title: 'Delete this review?', message: 'This review will be permanently deleted.', confirmLabel: 'Delete', tone: 'danger' }))) return;
    this.reviewService.deleteReview(review.id).subscribe({ next: () => this.reviews.update(items => items.filter((item) => item.id !== review.id)), error: () => this.message.set('Could not delete review.') });
  }
}
