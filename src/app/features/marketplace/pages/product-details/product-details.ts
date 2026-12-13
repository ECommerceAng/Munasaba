import { CompaniesApiService } from '@core/api/companies-api.service';
import { CurrencyService } from '@core/i18n/currency.service';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild, computed, signal } from '@angular/core';
import { forkJoin, Subscription } from 'rxjs';
import { ActivatedRoute, Router } from '@angular/router';
import { ProductService } from '../../data-access/product.service';
import { getAverageProductRating, getProductImage, MarketplaceCompany, Product, ProductCategory, ProductReview } from '../../data-access/marketplace.models';
import { ProductDetailsService } from '../../data-access/product-details.service';
import { AuthService } from '@core/auth/auth.service';
import { CartService } from '../../../shop/data-access/cart.service';
import { RentalService } from '../../../rentals/data-access/rental.service';
import { RENTAL_DEPOSIT_RATE, rentalUnitCost, type RentalPeriod } from '../../../rentals/data-access/rental-quote';
import { firstValueFrom } from 'rxjs';

@Component({ selector: 'app-product-details', standalone: false, templateUrl: './product-details.html', styleUrls: ['./product-details.scss'] })
export class ProductDetailsComponent implements OnInit, OnDestroy {
  protected readonly rentalDepositRate = RENTAL_DEPOSIT_RATE;
  product = signal<Product | null>(null);
  reviews = signal<ProductReview[]>([]);
  ownCompanyId = signal('');
  loading = signal(true);
  message = signal('');
  @ViewChild('shareDialog') shareDialog?: ElementRef<HTMLDialogElement>;
  readonly shareData = signal<{ title: string; text: string; url: string; image: string } | null>(null);
  readonly sharePhoto = signal<File | null>(null);
  readonly shareClipboardPhoto = signal<Blob | null>(null);
  readonly copyingPhoto = signal(false);
  readonly canCopyPhoto = computed(() => !!this.shareClipboardPhoto() && typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function');
  readonly sharePhotoUrl = signal('');
  readonly sharePhotoLoading = signal(false);
  readonly shareBusy = signal(false);
  readonly shareError = signal('');
  readonly nativeSharing = typeof navigator.share === 'function';
  readonly photoSharing = computed(() => {
    const photo = this.sharePhoto();
    try { return !!photo && this.nativeSharing && navigator.canShare?.({ files: [photo] }) === true; }
    catch { return false; }
  });
  readonly localSharing = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
  private sharePhotoRequest?: AbortController;
  private shareVersion = 0;
  allProducts = signal<Product[]>([]);
  companies = signal<MarketplaceCompany[]>([]);
  categories = signal<ProductCategory[]>([]);
  selectedImage = signal('');
  checking = signal(false);
  purchasing = signal(false);
  savingWishlist = signal(false);
  availabilityMessage = signal('');
  reviewsError = signal('');
  posting = signal(false);
  reacting = signal(false);
  private subscriptions = new Subscription();
  private pageRequests = new Subscription();
  private availabilityRequest?: Subscription;
  readonly today = new Date().toLocaleDateString('en-CA');
  purchaseQuantity = 1;
  readonly descriptionExpanded = signal(false);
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

  constructor(private route: ActivatedRoute, private productService: ProductService, private detailsService: ProductDetailsService, readonly auth: AuthService, private router: Router, private cart: CartService, private rentals: RentalService, private companyApi: CompaniesApiService, readonly currency: CurrencyService) {}

  ngOnInit(): void {
    void this.auth.ready.then(() => {
      const user = this.auth.profile();
      if (user && this.auth.canManageEquipment()) this.subscriptions.add(this.companyApi.getByOwner(user.id).subscribe(company => {
        if (this.auth.profile()?.id === user.id) this.ownCompanyId.set(company?.id || '');
      }));
    });
    this.subscriptions.add(this.productService.getCompanies().subscribe({ next: (items) => this.companies.set(items), error: () => this.companies.set([]) }));
    this.subscriptions.add(this.productService.getCategories().subscribe({ next: (items) => this.categories.set(items), error: () => this.categories.set([]) }));
    this.subscriptions.add(this.route.paramMap.subscribe((params) => this.loadProduct(params.get('id'))));
  }

  ngOnDestroy(): void {
    this.closeShare();
    this.subscriptions.unsubscribe();
    this.pageRequests.unsubscribe();
    this.availabilityRequest?.unsubscribe();
  }

  private loadProduct(id: string | null): void {
    this.closeShare();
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
    this.descriptionExpanded.set(false);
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
        const requested = Number(this.route.snapshot.queryParamMap.get('quantity'));
        if (Number.isSafeInteger(requested) && requested > 0) this.quantity = this.purchaseQuantity = requested;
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
    if (product?.stockVerified === false) return 0;
    return product ? Math.max(0, product.offerType === 'rent' ? Number(product.totalQuantity || 0) - Number(product.soldQuantity || 0) - Number(product.reservedQuantity || 0) : product.quantity) : 0;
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

  get canReply(): boolean { return this.auth.canUseCustomerFeatures() || (this.auth.canManageEquipment() && this.product()?.companyId === this.ownCompanyId()); }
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
  /** Only the specifications a shopper needs: type, material and condition. */
  keySpecs(item: Product): { label: string; value: string }[] {
    const specs = item.specifications && typeof item.specifications === 'object' ? item.specifications : {};
    const type = specs['productType'] ?? specs['type'];
    return [
      { label: 'Type', value: typeof type === 'string' ? type.trim() : '' },
      { label: 'Material', value: item.material?.trim() || '' },
      { label: 'Condition', value: item.condition?.trim() || '' },
    ].filter((row) => !!row.value);
  }
  stepQuantity(delta: number): void {
    const next = (Number(this.purchaseQuantity) || 1) + delta;
    this.purchaseQuantity = Math.min(Math.max(1, next), Math.max(1, this.availableQuantity));
  }
  invalidateAvailability(): void {
    this.availabilityRequest?.unsubscribe();
    this.checking.set(false);
    this.availabilityMessage.set('');
  }
  get purchaseSubtotal(): number { return this.purchaseQuantity * Number(this.product()?.salePrice || 0); }
  get purchaseTotal(): number { return this.purchaseSubtotal + Number(this.product()?.deliveryFee || 0); }

  private signedIn(): boolean {
    if (this.auth.profile() && this.auth.emailVerified()) return true;
    void this.router.navigate(['/account/login'], { queryParams: { returnUrl: this.router.url } });
    return false;
  }
  get eventId(): string | null { return this.route.snapshot.queryParamMap.get('eventId'); }
  async buyNow(): Promise<void> {
    const product = this.product();
    if (!product?.id || !this.canBuy || this.purchasing() || !this.signedIn()) return;
    if (!Number.isSafeInteger(this.purchaseQuantity) || this.purchaseQuantity < 1 || this.purchaseQuantity > this.availableQuantity) {
      this.message.set('Choose a quantity within the available stock.'); return;
    }
    this.purchasing.set(true);
    try {
      await this.cart.add(product.id, this.purchaseQuantity, this.eventId);
      await this.router.navigate(['/shop/cart']);
    } catch { this.message.set('Could not save your cart. Please try again.'); }
    finally { this.purchasing.set(false); }
  }

  get rentalDays(): number {
    if (!this.rentalStart || !this.rentalEnd) return 0;
    const days = Math.ceil((new Date(this.rentalEnd).getTime() - new Date(this.rentalStart).getTime()) / 86400000);
    return Math.max(0, days);
  }

  chooseRentalPeriod(period: RentalPeriod): void {
    this.rentalStart = period.startDate;
    this.rentalEnd = period.endDate;
    this.invalidateAvailability();
  }

  get rentalTotal(): number {
    const product = this.product();
    if (!product) return 0;
    const daily = Number(product.dailyRentalPrice) || 0;
    const weekly = Number(product.weeklyRentalPrice) || 0;
    return this.quantity * rentalUnitCost({dailyRate: daily, weeklyRate: weekly}, this.rentalDays);
  }

  async checkRental(): Promise<void> {
    const product = this.product();
    if (!product?.id || !this.canRent || this.checking() || !this.signedIn()) return;
    if (this.rentalDays < this.minimumDays) { this.availabilityMessage.set('Return date must be after the start date and respect the minimum rental duration.'); return; }
    if (this.rentalStart < this.today) { this.availabilityMessage.set('Choose a current or future date.'); return; }
    this.checking.set(true);
    try {
      await this.cart.addRental(product.id, this.quantity, { startDate: this.rentalStart, endDate: this.rentalEnd }, this.eventId);
      await this.router.navigate(['/shop/cart']);
    } catch (error) { this.availabilityMessage.set(error instanceof Error ? error.message : 'Could not save your rental cart. Please try again.'); }
    finally { this.checking.set(false); }
  }

  scrollTo(event: Event, id: string): void {
    event.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  addToWishlist(): void {
    const product = this.product();
    if (!product?.id || !this.signedIn() || this.savingWishlist()) return;
    this.savingWishlist.set(true);
    this.productService.addToWishlist({ productId: product.id, productName: product.name, customerId: this.auth.profile()!.id })
      .subscribe({
        next: () => { this.savingWishlist.set(false); this.message.set('Product added to your wishlist.'); },
        error: () => { this.savingWishlist.set(false); this.message.set('Wishlist resource is unavailable in MockAPI. Check its endpoint.'); },
      });
  }

  postReview(): void {
    const product = this.product();
    if (!product?.id || !this.reviewText.trim() || this.posting() || !this.signedIn()) return;
    this.posting.set(true);

    const review: ProductReview = {
      userId: this.auth.profile()!.id,
      targetId: product.id, productName: product.name, targetName: product.name,
      targetType: 'product',
      companyId: product.companyId || '',
      type: 'review',
      parentId: null,
      rating: this.commentOnly ? 0 : this.rating,
      comment: this.reviewText.trim(),
      likedBy: [],
      status: 'visible',
      createdAt: new Date().toISOString(),
      customerName: this.auth.profile()!.fullName,
      customerId: this.auth.profile()!.id,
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
    if (!review.id || this.reacting() || !this.signedIn()) return;
    this.reacting.set(true);
    const userId = this.auth.profile()!.id;
    const likedBy = Array.isArray(review.likedBy) ? review.likedBy : [];
    const alreadyLiked = likedBy.includes(userId);
    const updated: ProductReview = {
      ...review,
      likedBy: alreadyLiked ? likedBy.filter((id) => id !== userId) : [...likedBy, userId],
      likes: alreadyLiked ? likedBy.length - 1 : likedBy.length + 1,
    };

    this.pageRequests.add(this.productService.reactToReview(review.id).subscribe({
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
    if (!product?.id || !review.id || !this.replyText.trim() || this.posting() || !this.signedIn()) return;
    this.posting.set(true);

    const reply: ProductReview = {
      userId: this.auth.profile()!.id,
      targetId: product.id, productName: product.name, targetName: product.name,
      targetType: 'product',
      companyId: product.companyId || '',
      type: 'reply',
      parentId: review.id,
      rating: 0,
      comment: this.replyText.trim(),
      likedBy: [],
      status: 'visible',
      createdAt: new Date().toISOString(),
      customerName: this.auth.profile()!.fullName,
      customerId: this.auth.profile()!.id,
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
    const product = this.product();
    const productId = review?.targetId || review?.productId || product?.id;
    if (!productId) return;
    this.closeShare();
    const url = `${window.location.origin}/marketplace/products/${encodeURIComponent(productId)}${review?.id ? '#review-' + encodeURIComponent(review.id) : ''}`;
    const title = product?.name || review?.productName || 'Munasaba product';
    const price = product ? this.currency.format(product.offerType === 'rent' ? product.dailyRentalPrice : product.salePrice,
      document.documentElement.lang === 'ar' ? 'ar-JO' : 'en-US') + (product.offerType === 'rent' ? ' / day' : '') : '';
    const text = [title, review ? review.comment : product?.description, price].filter(Boolean).join('\n');
    this.shareData.set({ title, text, url, image: product ? getProductImage(product) : '' });
    this.shareDialog?.nativeElement.showModal();
    const version = this.shareVersion;
    const image = this.shareData()!.image;
    if (!image) return;
    this.sharePhotoLoading.set(true);
    const request = this.sharePhotoRequest = new AbortController();
    const timeout = setTimeout(() => request.abort(), 12000);
    try {
      const response = await fetch(image, { signal: request.signal });
      if (!response.ok) throw new Error('Image unavailable');
      let photo = await response.blob();
      if (!['image/jpeg','image/png','image/webp'].includes(photo.type) || photo.size > 5 * 1024 * 1024 || !photo.size) throw new Error('Unsupported photo');
      const prepared = await this.prepareShareImage(photo);
      photo = prepared.photo;
      if (version !== this.shareVersion) return;
      this.shareClipboardPhoto.set(prepared.png);
      const extension = photo.type.split('/')[1].replace('jpeg', 'jpg');
      this.sharePhoto.set(new File([photo], `munasaba-product-${productId}.${extension}`, { type: photo.type }));
      this.sharePhotoUrl.set(URL.createObjectURL(photo));
    } catch {
      if (version === this.shareVersion) this.shareError.set('The photo could not be prepared. You can still share the product details.');
    } finally {
      clearTimeout(timeout);
      if (version === this.shareVersion) this.sharePhotoLoading.set(false);
    }
  }

  /** JPEG attachments work with more sharing apps than catalog WebP images. */
  private async prepareShareImage(photo: Blob): Promise<{ photo: Blob; png: Blob | null }> {
    const canCopy = typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function';
    if (photo.type === 'image/png') return { photo, png: photo };
    if ((photo.type !== 'image/webp' && !canCopy) || typeof createImageBitmap !== 'function') return { photo, png: null };
    let bitmap: ImageBitmap | undefined;
    try {
      bitmap = await createImageBitmap(photo);
      const ratio = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
      const context = canvas.getContext('2d');
      if (!context) return { photo, png: null };
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const [jpeg, png] = await Promise.all([
        photo.type === 'image/webp' ? new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9)) : Promise.resolve(null),
        canCopy ? new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png')) : Promise.resolve(null),
      ]);
      return { photo: jpeg?.size && jpeg.size <= 5 * 1024 * 1024 ? jpeg : photo, png: png?.type === 'image/png' ? png : null };
    } catch { return { photo, png: null }; }
    finally { bitmap?.close(); }
  }

  async shareWithApps(): Promise<void> {
    const data = this.shareData();
    if (!data || this.shareBusy() || this.sharePhotoLoading()) return;
    const photo = this.sharePhoto();
    if (!photo) { this.shareError.set('The photo could not be prepared. You can still share the product details.'); return; }
    if (!this.photoSharing()) { this.shareError.set('Download the photo and attach it in your app.'); return; }
    // The photo is prepared before this click, retaining the required user activation.
    const payload: ShareData = { files: [photo], title: data.title, text: data.text, url: data.url };
    const version = this.shareVersion;
    this.shareBusy.set(true);
    this.shareError.set('');
    try {
      await navigator.share(payload);
      if (version === this.shareVersion) this.closeShare();
    } catch (error) {
      if (version === this.shareVersion && !(error && typeof error === 'object' && 'name' in error && error.name === 'AbortError')) this.shareError.set('Download the photo and attach it in your app.');
    } finally { this.shareBusy.set(false); }
  }

  async shareToApp(app: 'whatsapp' | 'telegram'): Promise<void> {
    const data = this.shareData();
    const photo = this.sharePhoto();
    if (!data || !photo || !this.sharePhotoUrl() || this.sharePhotoLoading() || this.shareBusy() || this.copyingPhoto()) return;
    const version = this.shareVersion;
    this.shareBusy.set(true);
    this.shareError.set('');
    const clipboardPhoto = this.shareClipboardPhoto();
    const copy = this.canCopyPhoto() && clipboardPhoto;
    try {
      // Start clipboard access and open the app in the click's activation scope.
      // App web links cannot attach files; the user pastes or attaches the image.
      let copying: Promise<boolean> = Promise.resolve(false);
      if (copy) {
        try {
          copying = navigator.clipboard.write([new ClipboardItem({ 'image/png': clipboardPhoto! })])
            .then(() => true, () => false);
        } catch { /* Offer the download action when clipboard access is denied. */ }
      } else {
        const download = document.createElement('a');
        download.href = this.sharePhotoUrl();
        download.download = photo.name;
        download.click();
      }
      const productUrl = data.url;
      const message = [data.text, productUrl].filter(Boolean).join('\n\n');
      const appUrl = app === 'whatsapp'
        ? `https://wa.me/?text=${encodeURIComponent(message)}`
        : `https://t.me/share/url?url=${encodeURIComponent(productUrl)}&text=${encodeURIComponent(data.text)}`;
      window.open(appUrl, '_blank', 'noopener,noreferrer');
      const copied = await copying;
      if (version !== this.shareVersion) return;
      this.shareError.set(copy
        ? copied ? 'Photo copied. Choose a chat in the opened app and paste the photo to send it.'
          : 'Photo copying was blocked. Download the product photo below, then attach it in the opened app.'
        : 'Photo downloaded. Choose a chat in the opened app and attach the downloaded photo.');
    } finally { this.shareBusy.set(false); }
  }

  async copySharePhoto(): Promise<void> {
    const photo = this.shareClipboardPhoto();
    if (!photo || !this.canCopyPhoto() || this.copyingPhoto()) return;
    const version = this.shareVersion;
    this.copyingPhoto.set(true);
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': photo })]);
      if (version === this.shareVersion) this.shareError.set('Photo copied. Paste it in your app.');
    } catch {
      if (version === this.shareVersion) this.shareError.set('Download the photo and attach it in your app.');
    } finally { this.copyingPhoto.set(false); }
  }

  async copyShareLink(): Promise<void> {
    const data = this.shareData();
    if (!data) return;
    try { await navigator.clipboard.writeText(data.url); this.shareError.set('Product link copied.'); }
    catch { this.shareError.set(`Copy this link to share: ${data.url}`); }
  }

  closeShare(): void {
    this.shareVersion++;
    this.sharePhotoRequest?.abort();
    if (this.sharePhotoUrl()) URL.revokeObjectURL(this.sharePhotoUrl());
    this.sharePhotoUrl.set('');
    this.sharePhoto.set(null);
    this.shareClipboardPhoto.set(null);
    this.sharePhotoLoading.set(false);
    this.shareData.set(null);
    this.shareError.set('');
    if (this.shareDialog?.nativeElement.open) this.shareDialog.nativeElement.close();
  }
}
