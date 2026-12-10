import { AuthService } from '@core/auth/auth.service';
import { Component, OnInit, signal } from '@angular/core';
import { ProductReview } from '../../../marketplace/data-access/marketplace.models';
import { ReviewService } from '../../data-access/review.service';

@Component({ selector: 'app-my-reviews', standalone: false, templateUrl: './my-reviews.html' })
export class MyReviewsComponent implements OnInit {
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
  remove(review: ProductReview): void {
    if (!review.id) return;
    this.reviewService.deleteReview(review.id).subscribe({ next: () => this.reviews.update(items => items.filter((item) => item.id !== review.id)), error: () => this.message.set('Could not delete review.') });
  }
}
