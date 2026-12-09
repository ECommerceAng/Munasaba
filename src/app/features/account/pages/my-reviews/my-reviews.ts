import { Component, OnInit } from '@angular/core';
import { ProductReview } from '../../../marketplace/data-access/marketplace.models';
import { ReviewService } from '../../data-access/review.service';

@Component({ selector: 'app-my-reviews', standalone: false, templateUrl: './my-reviews.html' })
export class MyReviewsComponent implements OnInit {
  reviews: ProductReview[] = [];
  editingId = '';
  draft = '';
  message = '';
  constructor(private reviewService: ReviewService) {}
  ngOnInit(): void {
    this.reviewService.getReviews().subscribe({ next: (reviews) => this.reviews = reviews.filter((r) => r.customerId === 'demo-customer'), error: () => this.message = 'تعذر تحميل التقييمات. تحققي من إعداد MockAPI.' });
  }
  edit(review: ProductReview): void { this.editingId = review.id || ''; this.draft = review.comment; }
  save(review: ProductReview): void {
    if (!review.id || !this.draft.trim()) return;
    const updated = { ...review, comment: this.draft.trim() };
    this.reviewService.updateReview(review.id, updated).subscribe({ next: (saved) => { this.reviews = this.reviews.map((item) => item.id === saved.id ? saved : item); this.editingId = ''; this.message = 'تم تحديث التقييم.'; }, error: () => this.message = 'تعذر تحديث التقييم.' });
  }
  remove(review: ProductReview): void {
    if (!review.id) return;
    this.reviewService.deleteReview(review.id).subscribe({ next: () => this.reviews = this.reviews.filter((item) => item.id !== review.id), error: () => this.message = 'تعذر حذف التقييم.' });
  }
}
