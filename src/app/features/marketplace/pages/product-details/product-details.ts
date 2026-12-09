import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { forkJoin, Subscription } from 'rxjs';
import { ActivatedRoute } from '@angular/router';
import { ProductService } from '../../data-access/product.service';
import { getAverageProductRating, getProductImage, MarketplaceCompany, Product, ProductCategory, ProductReview } from '../../data-access/marketplace.models';
import { ProductDetailsService } from '../../data-access/product-details.service';
import { PurchaseOrder, remainingRentalStock } from '../../data-access/product-details.models';

@Component({ selector: 'app-product-details', standalone: false, templateUrl: './product-details.html', styleUrls: ['./product-details.scss'] })
export class ProductDetailsComponent implements OnInit, OnDestroy {
  product = signal<Product | null>(null);
  reviews = signal<ProductReview[]>([]);
  loading = signal(true);
  message = signal('');
  allProducts = signal<Product[]>([]);
  companies = signal<MarketplaceCompany[]>([]);
  categories = signal<ProductCategory[]>([]);
  selectedImage = signal('');
  checking = signal(false);
  purchasing = signal(false);
  availabilityMessage = signal('');
  reviewsError = signal('');
  posting = signal(false);
  reacting = signal(false);
  private subscriptions = new Subscription();
  private pageRequests = new Subscription();
  private availabilityRequest?: Subscription;
  readonly today = new Date().toLocaleDateString('en-CA');
  purchaseQuantity = 1;
  city = '';
  street = '';
  purchaseConfirmed = false;
  commentOnly = false;

  quantity = 1;
  rentalStart = '';
  rentalEnd = '';
  reviewText = '';
  replyText = '';
  replyingTo = '';
  rating = 5;

  constructor(private route: ActivatedRoute, private productService: ProductService, private detailsService: ProductDetailsService) {}

  ngOnInit(): void {
    this.subscriptions.add(this.productService.getCompanies().subscribe({ next: (items) => this.companies.set(items), error: () => this.companies.set([]) }));
    this.subscriptions.add(this.productService.getCategories().subscribe({ next: (items) => this.categories.set(items), error: () => this.categories.set([]) }));
    this.subscriptions.add(this.route.paramMap.subscribe((params) => this.loadProduct(params.get('id'))));
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    this.pageRequests.unsubscribe();
    this.availabilityRequest?.unsubscribe();
  }

  private loadProduct(id: string | null): void {
    this.pageRequests.unsubscribe();
    this.pageRequests = new Subscription();
    this.invalidateAvailability();
    this.product.set(null);
    this.reviews.set([]);
    this.selectedImage.set('');
    this.loading.set(true);
    this.message.set('');
    this.reviewsError.set('');
    this.quantity = this.purchaseQuantity = 1;
    this.rentalStart = this.rentalEnd = this.reviewText = this.replyText = this.replyingTo = '';
    this.purchaseConfirmed = false;
    this.posting.set(false);
    this.reacting.set(false);
    this.purchasing.set(false);
    if (!id) {
      this.loading.set(false);
      this.message.set('Product ID is missing.');
      return;
    }

    this.pageRequests.add(this.productService.getProduct(id).subscribe({
      next: (product) => {
        this.product.set(product);
        this.loading.set(false);
      },
      error: () => {
        this.message.set('Could not load this product.');
        this.loading.set(false);
      },
    }));

    this.pageRequests.add(this.productService.getReviews().subscribe({
      next: (reviews) => this.reviews.set(reviews.filter((review) =>
        (review.targetId || review.productId) === id && review.targetType === 'product' &&
        (!review.status || review.status === 'visible'))),
      error: () => this.reviewsError.set('Could not load reviews. Please reload the page.'),
    }));
    this.pageRequests.add(this.productService.getProducts().subscribe({
      next: (products) => this.allProducts.set(products),
      error: () => this.allProducts.set([]),
    }));
  }

  get availableQuantity(): number {
    const product = this.product();
    return product ? Math.max(0, Math.floor(Number(product.totalQuantity ?? product.quantity ?? 0) - Number(product.soldQuantity || 0)
      - (product.offerType === 'sale' ? Number(product.rentedQuantity || 0) : 0))) : 0;
  }

  get imageUrl(): string {
    const product = this.product();
    return this.selectedImage() || (product ? getProductImage(product) : 'https://placehold.co/800x600?text=Eventora');
  }

  get averageRating(): number | null {
    const product = this.product();
    return getAverageProductRating(product?.id, this.reviews(), product?.rating);
  }

  get photos(): string[] {
    const product = this.product();
    if (!product) return [];
    const images = Array.isArray(product.images) ? product.images : product.images ? [product.images] : [];
    return [...new Set([...images, product.imageUrl].filter((image): image is string => typeof image === 'string' && !!image.trim()))];
  }

  get canBuy(): boolean { return this.product()?.offerType === 'sale'; }
  get canRent(): boolean { return this.product()?.offerType === 'rent'; }
  get companyName(): string {
    const product = this.product();
    return this.companies().find((company) => company.id === product?.companyId)?.name || product?.company || 'Company unavailable';
  }
  get categoryName(): string {
    const product = this.product();
    return this.categories().find((category) => category.id === product?.categoryId)?.name || product?.category || 'Category unavailable';
  }
  get minimumDays(): number {
    const terms = this.product()?.rentalTerms;
    return terms && typeof terms === 'object' ? Math.max(1, Number(terms['minimumDays']) || 1) : 1;
  }
  get similarProducts(): Product[] {
    const product = this.product();
    return this.allProducts().filter((item) => item.id !== product?.id && !!product?.categoryId && item.categoryId === product.categoryId).slice(0, 4);
  }
  get mainReviews(): ProductReview[] { return this.reviews().filter((review) => !review.parentId && !review.parentReviewId); }
  repliesFor(review: ProductReview): ProductReview[] {
    return this.reviews().filter((reply) => (reply.parentId || reply.parentReviewId) === review.id);
  }
  getImage(product: Product): string { return getProductImage(product); }
  entries(value: unknown): { label: string; value: string }[] {
    if (!value) return [];
    if (typeof value !== 'object') return [{ label: 'Details', value: String(value) }];
    return Object.entries(value).map(([label, detail]) => ({
      label: label.replace(/([A-Z])/g, ' $1'),
      value: typeof detail === 'object' ? JSON.stringify(detail) : String(detail),
    }));
  }
  invalidateAvailability(): void {
    this.availabilityRequest?.unsubscribe();
    this.checking.set(false);
    this.availabilityMessage.set('');
  }
  get purchaseSubtotal(): number { return this.purchaseQuantity * Number(this.product()?.salePrice || 0); }
  get purchaseTotal(): number { return this.purchaseSubtotal + Number(this.product()?.deliveryFee || 0); }

  buyNow(): void {
    const product = this.product();
    if (!product?.id || !this.canBuy || this.purchasing()) return;
    if (!Number.isInteger(this.purchaseQuantity) || this.purchaseQuantity < 1 || this.purchaseQuantity > this.availableQuantity ||
      !this.city.trim() || !this.street.trim() || !this.purchaseConfirmed) {
      this.message.set('Enter a valid quantity, delivery address, and confirm your purchase request.');
      return;
    }
    this.purchasing.set(true);
    this.pageRequests.add(this.productService.getProduct(product.id).subscribe({
      next: (latest) => {
        this.product.set(latest);
        if (!this.canBuy || this.purchaseQuantity > this.availableQuantity || Number(latest.salePrice) !== Number(product.salePrice) || Number(latest.deliveryFee || 0) !== Number(product.deliveryFee || 0)) {
          this.purchasing.set(false);
          this.purchaseConfirmed = false;
          this.message.set('The price, product, or available stock has changed. Please review and confirm your request again.');
          return;
        }
        const createdAt = new Date().toISOString();
        const order: PurchaseOrder = {
          orderNumber: `ORD-${Date.now()}`, checkoutGroupId: `direct-${Date.now()}`, userId: '1',
          companyId: latest.companyId || '', eventId: null, rfqId: null,
          items: [{ productId: product.id!, productName: latest.name, quantity: this.purchaseQuantity,
            unitPrice: Number(latest.salePrice), total: this.purchaseSubtotal }],
          subtotal: this.purchaseSubtotal, deliveryFee: Number(latest.deliveryFee || 0), discount: 0,
          totalPrice: this.purchaseTotal, deliveryAddress: { city: this.city.trim(), street: this.street.trim() },
          payment: { method: 'cash', status: 'pending', isMock: true }, orderStatus: 'pending',
          statusHistory: [{ status: 'pending', at: createdAt }], createdAt,
        };
        this.pageRequests.add(this.detailsService.purchase(order).subscribe({
          next: (saved) => {
            this.purchasing.set(false);
            this.purchaseConfirmed = false;
            this.message.set(`Purchase request ${saved.orderNumber} created. Payment is pending; availability is subject to company confirmation.`);
          },
          error: () => { this.purchasing.set(false); this.message.set('Could not create your purchase request. Please try again.'); },
        }));
      },
      error: () => { this.purchasing.set(false); this.message.set('Could not verify the latest product stock. Please try again.'); },
    }));
  }

  get rentalDays(): number {
    if (!this.rentalStart || !this.rentalEnd) return 0;
    const days = Math.ceil((new Date(this.rentalEnd).getTime() - new Date(this.rentalStart).getTime()) / 86400000);
    return Math.max(0, days);
  }

  get rentalTotal(): number {
    const product = this.product();
    if (!product) return 0;
    const daily = Number(product.dailyRentalPrice) || 0;
    const weekly = Number(product.weeklyRentalPrice) || 0;
    const dailyTotal = this.rentalDays * daily;
    const weeklyTotal = Math.floor(this.rentalDays / 7) * weekly + (this.rentalDays % 7) * daily;
    return this.quantity * (weekly > 0 ? Math.min(dailyTotal, weeklyTotal) : dailyTotal);
  }

  checkRental(): void {
    this.invalidateAvailability();
    const product = this.product();
    if (!product?.id || !this.canRent || !this.rentalDays || this.rentalStart < this.today ||
      !Number.isInteger(this.quantity) || this.quantity < 1 || this.quantity > this.availableQuantity || this.rentalDays < this.minimumDays ||
      (product.availabilityStart && this.rentalStart < product.availabilityStart) ||
      (product.availabilityEnd && this.rentalEnd > product.availabilityEnd)) {
      this.availabilityMessage.set(`Choose valid dates (at least ${this.minimumDays} day(s)) and a quantity within the available stock.`);
      return;
    }
    this.checking.set(true);
    this.availabilityRequest = forkJoin({ product: this.productService.getProduct(product.id), rentals: this.detailsService.getRentals(), blocks: this.detailsService.getAvailability() }).subscribe({
      next: ({ product: latest, rentals, blocks }) => {
        this.product.set(latest);
        if (!this.canRent || this.rentalDays < this.minimumDays ||
          (latest.availabilityStart && this.rentalStart < latest.availabilityStart) ||
          (latest.availabilityEnd && this.rentalEnd > latest.availabilityEnd)) {
          this.checking.set(false);
          this.availabilityMessage.set('Rental terms or available dates have changed. Please review your selection.');
          return;
        }
        const available = remainingRentalStock(this.availableQuantity, product.id!, this.rentalStart, this.rentalEnd, rentals, blocks);
        this.availabilityMessage.set(this.quantity <= available
          ? `Available: ${available} units for your selected dates. Rental estimate: ${this.rentalTotal.toFixed(2)} JOD, excluding deposit and delivery.`
          : `Only ${available} units are available for these dates. Choose another quantity or date range.`);
        this.checking.set(false);
      },
      error: () => { this.checking.set(false); this.availabilityMessage.set('Could not check availability. Please try again.'); },
    });
  }

  addToWishlist(): void {
    const product = this.product();
    if (!product?.id) return;
    this.productService.addToWishlist({ productId: product.id, productName: product.name, customerId: 'demo-customer' })
      .subscribe({
        next: () => this.message.set('Product added to your wishlist.'),
        error: () => this.message.set('Wishlist resource is unavailable in MockAPI. Check its endpoint.'),
      });
  }

  postReview(): void {
    const product = this.product();
    if (!product?.id || !this.reviewText.trim() || this.posting()) return;
    this.posting.set(true);

    const review: ProductReview = {
      userId: '1',
      targetId: product.id,
      targetType: 'product',
      companyId: product.companyId || '1',
      type: 'review',
      parentId: null,
      rating: this.commentOnly ? 0 : this.rating,
      comment: this.reviewText.trim(),
      likedBy: [],
      status: 'visible',
      createdAt: new Date().toISOString(),
      customerName: 'Guest',
      customerId: '1',
      date: new Date().toISOString(),
    };

    this.pageRequests.add(this.productService.addReview(review).subscribe({
      next: (saved) => {
        this.posting.set(false);
        this.reviews.update((reviews) => [saved, ...reviews]);
        this.reviewText = '';
        this.message.set('Your review has been posted.');
      },
      error: () => { this.posting.set(false); this.message.set('Could not post your review.'); },
    }));
  }

  like(review: ProductReview): void {
    if (!review.id || this.reacting()) return;
    this.reacting.set(true);
    const userId = '1';
    const likedBy = Array.isArray(review.likedBy) ? review.likedBy : [];
    const alreadyLiked = likedBy.includes(userId);
    const updated: ProductReview = {
      ...review,
      likedBy: alreadyLiked ? likedBy.filter((id) => id !== userId) : [...likedBy, userId],
      likes: alreadyLiked ? likedBy.length - 1 : likedBy.length + 1,
    };

    this.pageRequests.add(this.productService.updateReview(review.id, updated).subscribe({
      next: (saved) => {
        this.reacting.set(false);
        this.reviews.update((reviews) => reviews.map((item) => item.id === saved.id ? saved : item));
      },
      error: () => { this.reacting.set(false); this.message.set('Could not update your reaction.'); },
    }));
  }

  reply(review: ProductReview): void {
    this.replyingTo = review.id || '';
    this.replyText = '';
  }

  postReply(review: ProductReview): void {
    const product = this.product();
    if (!product?.id || !review.id || !this.replyText.trim() || this.posting()) return;
    this.posting.set(true);

    const reply: ProductReview = {
      userId: '1',
      targetId: product.id,
      targetType: 'product',
      companyId: product.companyId || '1',
      type: 'reply',
      parentId: review.id,
      rating: 0,
      comment: this.replyText.trim(),
      likedBy: [],
      status: 'visible',
      createdAt: new Date().toISOString(),
      customerName: 'Guest',
      customerId: '1',
      date: new Date().toISOString(),
    };

    this.pageRequests.add(this.productService.addReview(reply).subscribe({
      next: (saved) => {
        this.posting.set(false);
        this.reviews.update((reviews) => [...reviews, saved]);
        this.replyText = '';
        this.replyingTo = '';
        this.message.set('Your reply has been posted.');
      },
      error: () => { this.posting.set(false); this.message.set('Could not send your reply.'); },
    }));
  }

  async share(review?: ProductReview): Promise<void> {
    const productId = review?.targetId || review?.productId || this.product()?.id;
    if (!productId) return;
    const url = `${window.location.origin}/marketplace/products/${productId}${review?.id ? '#review-' + review.id : ''}`;
    try {
      await navigator.clipboard.writeText(review ? `${review.comment}\n${url}` : url);
      this.message.set('Share link copied to clipboard.');
    } catch { this.message.set(`Copy this link to share: ${url}`); }
  }
}
