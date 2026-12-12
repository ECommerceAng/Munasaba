import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AiSessionsApiService } from '@core/api/ai-sessions-api.service';
import { aiRecord, aiText, aiTexts } from '../../../ai/data-access/equipment-ai.models';
import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { NgForm } from '@angular/forms';
import {
  hasProductName,
  MarketplaceCompany,
  Product,
  ProductCategory,
} from '../../../marketplace/data-access/marketplace.models';
import { ProductService } from '../../../marketplace/data-access/product.service';
import { inventoryCounts } from '../../data-access/inventory.models';
import { RENTAL_DEPOSIT_RATE } from '../../../rentals/data-access/rental-quote';
import { SellerProductService } from '../../data-access/seller-product.service';
import { ProductAiChange } from '../../components/product-ai-tools';
import {
  MAX_PRODUCT_PHOTOS,
  prepareProductPhoto,
  productPhotos,
  validatePhotoSelection,
} from '../../data-access/product-photo';

const emptyProduct = (): Product => ({
  clientRequestId: crypto.randomUUID(),
  status: 'active',
  deliveryFee: 0,
  rentalTerms: { minimumDays: 1 },
  name: '',
  company: '',
  companyId: '',
  categoryId: '',
  category: '',
  location: '',
  description: '',
  imageUrl: '',
  salePrice: 0,
  dailyRentalPrice: 0,
  weeklyRentalPrice: 0,
  quantity: 0,
  totalQuantity: 0,
  soldQuantity: 0,
  rentedQuantity: 0,
  condition: 'new',
  rating: 0,
  offerType: 'sale',
});

@Component({
  selector: 'app-manage-products',
  standalone: false,
  templateUrl: './manage-products.html',
  styleUrls: ['./manage-products.scss'],
})
export class ManageProductsComponent implements OnInit, OnDestroy {
  readonly productStep = signal(0);
  readonly productSteps = ['Basics', 'Price & stock', 'Photos & details', 'Review'] as const;
  private readonly progressStorageKey = 'munasaba-seller-product-step';
  protected readonly rentalDepositRate = RENTAL_DEPOSIT_RATE;
  products = signal<Product[]>([]);
  companies = signal<MarketplaceCompany[]>([]);
  categories = signal<ProductCategory[]>([]);
  loading = signal(true);
  saving = signal(false);
  deletingId = signal('');
  message = signal('');
  error = signal('');
  form: Product = emptyProduct();
  editingId = '';
  readonly photos = signal<string[]>([]);
  readonly photosBusy = signal(false);
  readonly photoError = signal('');
  readonly maxPhotos = MAX_PRODUCT_PHOTOS;
  private photoVersion = 0;
  aiContext = 0;
  private initialProductId = '';
  minimumRentalDays = 1;
  rentalNotes = '';
  specificationsText = '';
  counts = inventoryCounts;
  private requests = new Subscription();
  constructor(
    public sellerProductService: SellerProductService,
    private productService: ProductService,
    private route: ActivatedRoute,
    private aiHistory: AiSessionsApiService,
  ) {}
  ngOnInit(): void {
    try {
      const savedStep = Number(sessionStorage.getItem(this.progressStorageKey));
      if (Number.isInteger(savedStep) && savedStep >= 0 && savedStep < this.productSteps.length)
        this.productStep.set(savedStep);
    } catch { /* storage may be unavailable; the wizard still works for this visit */ }
    const aiSession = this.route.snapshot.queryParamMap.get('aiSession');
    this.initialProductId = aiSession ? '' : this.route.snapshot.queryParamMap.get('productId') || '';
    this.load();
    if (aiSession) void this.applyAiSession(aiSession);
    this.sellerProductService
      .ownedCompany()
      .then((company) => {
        this.companies.set([
          {
            id: company.id,
            name: company.name,
            category: '',
            location: '',
            description: company.description,
          },
        ]);
        this.form.companyId = company.id;
      })
      .catch((e) => this.error.set(e.message));
    this.requests.add(
      this.productService
        .getCategories()
        .subscribe({
          next: (items) =>
            this.categories.set(items.filter((c) => !c.type || c.type === 'product')),
          error: () => this.error.set('Could not load categories. Reload the page to try again.'),
        }),
    );
  }
  ngOnDestroy(): void {
    this.photoVersion++;
    this.requests.unsubscribe();
  }
  async selectPhotos(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files || []);
    input.value = '';
    if (!files.length || this.photosBusy() || this.saving()) return;
    const version = ++this.photoVersion;
    this.photoError.set('');
    try {
      validatePhotoSelection(files, this.photos().length);
      this.photosBusy.set(true);
      const added = await Promise.all(files.map(file => prepareProductPhoto(file)));
      if (version !== this.photoVersion) return;
      this.photos.update((photos) => [...new Set([...photos, ...added])]);
      this.form.imageUrl = this.photos()[0] || '';
    } catch (error) {
      if (version === this.photoVersion)
        this.photoError.set(
          error instanceof Error
            ? error.message
            : 'Could not prepare these photos. Choose another image.',
        );
    } finally {
      if (version === this.photoVersion) this.photosBusy.set(false);
    }
  }
  removePhoto(index: number): void {
    if (this.photosBusy() || this.saving()) return;
    this.photos.update((photos) => photos.filter((_, i) => i !== index));
    this.form.imageUrl = this.photos()[0] || '';
    this.photoError.set('');
  }
  makeMainPhoto(index: number): void {
    if (this.photosBusy() || this.saving() || !this.photos()[index]) return;
    this.photos.update((photos) => [photos[index], ...photos.filter((_, i) => i !== index)]);
    this.form.imageUrl = this.photos()[0];
  }
  aiProduct(): Product {
    // Pass a new snapshot so Angular refreshes the AI cards after template-driven form edits.
    return { ...this.form, specifications: this.specificationsText };
  }
  nextProductStep(_form: NgForm): void {
    this.error.set('');
    if (this.productStep() === 0 && (!this.form.name.trim() || !this.form.companyId || !this.form.categoryId)) {
      this.error.set('Enter a product name and choose a company and category to continue.');
      return;
    }
    if (this.productStep() === 1) {
      const price = Number(this.form.offerType === 'sale' ? this.form.salePrice : this.form.dailyRentalPrice);
      if (!Number.isFinite(price) || price <= 0 || !Number.isSafeInteger(Number(this.form.quantity)) || Number(this.form.quantity) < 0) {
        this.error.set('Enter a valid price and whole available quantity to continue.');
        return;
      }
      if (this.form.offerType === 'rent' && (!Number.isSafeInteger(this.minimumRentalDays) || this.minimumRentalDays < 1)) {
        this.error.set('Use a whole minimum rental duration of at least one day.');
        return;
      }
    }
    if (this.productStep() === 2) {
      if (!this.form.description.trim()) {
        this.error.set('Add a short product description to continue.');
        return;
      }
      if (this.form.status === 'active' && !this.form.condition?.trim()) {
        this.error.set('Confirm the actual equipment condition before publishing.');
        return;
      }
    }
    this.productStep.update(step => Math.min(step + 1, this.productSteps.length - 1));
    this.rememberProductStep();
    document.querySelector('#product-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  goToProductStep(step: number): void {
    if (step > this.productStep() || this.saving()) return;
    this.productStep.set(step);
    this.rememberProductStep();
    this.error.set('');
  }
  previousProductStep(): void {
    this.error.set('');
    this.productStep.update(step => Math.max(step - 1, 0));
    this.rememberProductStep();
    document.querySelector('#product-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  private rememberProductStep(): void {
    try { sessionStorage.setItem(this.progressStorageKey, String(this.productStep())); } catch { /* optional resume support */ }
  }
  private clearRememberedProductStep(): void {
    try { sessionStorage.removeItem(this.progressStorageKey); } catch { /* optional resume support */ }
  }
  applyAiChange(change: ProductAiChange): void {
    if (this.saving() || this.photosBusy()) return;
    // Each tool changes only its own fields, keeping stock, offer type and other suggestions intact.
    for (const field of ['name', 'description', 'condition', 'salePrice', 'dailyRentalPrice'] as const)
      if (change.fields?.[field] !== undefined)
        Object.assign(this.form, { [field]: change.fields[field] });
    const categoryId = change.fields?.categoryId;
    if (categoryId && this.categories().some(category => category.id === categoryId))
      this.form.categoryId = categoryId;
    if (change.specifications !== undefined) this.specificationsText = change.specifications;
    if (change.photo) {
      this.photos.update(photos => [change.photo!, ...photos.slice(1)]);
      this.form.imageUrl = change.photo;
      this.photoError.set('');
    }
  }
  load(): void {
    this.loading.set(true);
    this.requests.add(
      this.sellerProductService.getProducts().subscribe({
        next: (items) => {
          this.products.set(items);
          if (this.initialProductId) {
            const id = this.initialProductId;
            this.initialProductId = '';
            const product = items.find(item => item.id === id);
            if (product) this.edit(product);
            else this.error.set('This product does not belong to your company.');
          }
          this.loading.set(false);
        },
        error: () => {
          this.error.set('Could not load products. Please try again.');
          this.loading.set(false);
        },
      }),
    );
  }
  companyName(product: Product): string {
    return (
      this.companies().find((company) => company.id === product.companyId)?.name ||
      product.company ||
      'Company unavailable'
    );
  }
  categoryName(product: Product): string {
    return (
      this.categories().find((category) => category.id === product.categoryId)?.name ||
      product.category ||
      'Category unavailable'
    );
  }
  edit(product: Product): void {
    this.productStep.set(0);
    this.clearRememberedProductStep();
    this.aiContext++;
    this.photoVersion++;
    this.photosBusy.set(false);
    this.photoError.set('');
    this.editingId = product.id || '';
    this.photos.set(productPhotos(product));
    this.minimumRentalDays =
      typeof product.rentalTerms === 'object'
        ? Number(product.rentalTerms?.['minimumDays']) || 1
        : 1;
    this.rentalNotes =
      typeof product.rentalTerms === 'string'
        ? product.rentalTerms
        : String(product.rentalTerms?.['terms'] || '');
    this.specificationsText =
      typeof product.specifications === 'string'
        ? product.specifications
        : Object.entries(product.specifications || {})
            .filter(([key]) => key !== '_inventoryTracking')
            .map(([k, v]) => `${k}: ${v}`)
            .join('\n');
    const image = Array.isArray(product.images) ? product.images[0] : product.images;
    this.form = {
      ...product,
      imageUrl: image || product.imageUrl || '',
      quantity: this.counts(product).available,
      offerType: product.offerType === 'rent' ? 'rent' : 'sale',
    };
    this.message.set('');
    this.error.set('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  cancel(productForm?: NgForm): void {
    this.productStep.set(0);
    this.clearRememberedProductStep();
    this.aiContext++;
    this.photoVersion++;
    this.photos.set([]);
    this.photosBusy.set(false);
    this.photoError.set('');
    this.editingId = '';
    this.rentalNotes = this.specificationsText = '';
    this.minimumRentalDays = 1;
    this.form = { ...emptyProduct(), companyId: this.companies()[0]?.id || '' };
    productForm?.resetForm(this.form);
  }
  save(productForm?: NgForm): void {
    if (this.saving() || this.photosBusy()) return;
    if (this.productStep() !== this.productSteps.length - 1) {
      this.error.set('Complete the product steps before saving.');
      return;
    }
    this.error.set('');
    if (this.form.status === 'active' && !this.form.condition?.trim()) {
      this.error.set('Confirm the actual equipment condition before publishing.');
      return;
    }
    const company = this.companies().find((item) => item.id === this.form.companyId);
    const category = this.categories().find((item) => item.id === this.form.categoryId);
    const quantity = Number(this.form.quantity);
    const activePrice = Number(this.form.offerType === 'sale' ? this.form.salePrice : this.form.dailyRentalPrice);
    if (!Number.isFinite(activePrice) || activePrice <= 0) {
      this.error.set('Enter a price above zero.');
      return;
    }
    const prices =
      this.form.offerType === 'sale'
        ? [this.form.salePrice]
        : [this.form.dailyRentalPrice, this.form.weeklyRentalPrice];
    if (
      productForm?.invalid ||
      !hasProductName(this.form) ||
      !company ||
      !category ||
      !['sale', 'rent'].includes(this.form.offerType) ||
      !Number.isSafeInteger(quantity) ||
      quantity < 0 ||
      prices.some((price) => !Number.isFinite(Number(price)) || Number(price) < 0)
    ) {
      this.error.set(
        'Enter a product name, company, category, valid prices, and a whole available quantity.',
      );
      return;
    }
    if (
      this.form.offerType === 'rent' &&
      (!Number.isSafeInteger(this.minimumRentalDays) || this.minimumRentalDays < 1)
    ) {
      this.error.set('Use a whole minimum duration of at least one day.');
      return;
    }
    const deliveryFee = Number(this.form.deliveryFee ?? 0);
    if (
      (this.form.availabilityStart &&
        this.form.availabilityEnd &&
        this.form.availabilityEnd < this.form.availabilityStart) ||
      !Number.isFinite(deliveryFee) || deliveryFee < 0
    ) {
      this.error.set('Check the fees and availability dates.');
      return;
    }
    const stock = inventoryCounts(this.form);
    const images = [...new Set(this.photos())];
    const imageUrl = images[0] || '';
    const product: Product = {
      ...this.form,
      name: this.form.name.trim(),
      company: company.name,
      category: category.name,
      quantity,
      totalQuantity: quantity + stock.sold + stock.rented + stock.reserved,
      soldQuantity: Number(this.form.soldQuantity || 0),
      rentedQuantity: stock.rented,
      deliveryFee,
      imageUrl,
      images,
      specifications:
        typeof this.form.specifications === 'object' &&
        this.form.specifications?.['_inventoryTracking']
          ? {
              details: this.specificationsText.trim(),
              _inventoryTracking: this.form.specifications['_inventoryTracking'],
            }
          : this.specificationsText.trim(),
      rentalTerms: { minimumDays: this.minimumRentalDays, terms: this.rentalNotes.trim() },
      salePrice: this.form.offerType === 'sale' ? Number(this.form.salePrice) : 0,
      dailyRentalPrice: this.form.offerType === 'rent' ? Number(this.form.dailyRentalPrice) : 0,
      weeklyRentalPrice: this.form.offerType === 'rent' ? Number(this.form.weeklyRentalPrice) : 0,
    };
    const wasEditing = !!this.editingId;
    const request = wasEditing
      ? this.sellerProductService.updateProduct(this.editingId, product)
      : this.sellerProductService.addProduct(product);
    this.saving.set(true);
    this.requests.add(
      request.subscribe({
        next: () => {
          this.cancel(productForm);
          this.saving.set(false);
          this.message.set(wasEditing ? 'Product updated.' : 'Product added.');
          this.load();
        },
        error: (e) => {
          this.saving.set(false);
          this.error.set(e.status === 413
            ? 'The photos are still too large for MockAPI. Remove one photo and try again. Your form has been kept.'
            : e.message || 'Could not save this product. Please try again.');
        },
      }),
    );
  }
  private async applyAiSession(id: string): Promise<void> {
    try {
      const session = await firstValueFrom(this.aiHistory.getMine(id));
      if (!['seller-assistant', 'condition-check', 'dynamic-pricing'].includes(session.featureType))
        throw new Error('This analysis cannot be applied to a product form.');
      const source = aiRecord(session.input);
      const output = aiRecord(session.output);
      const productId = this.route.snapshot.queryParamMap.get('productId') || '';
      if (String(source['productId'] || '') !== productId)
        throw new Error('This analysis belongs to a different product.');
      const company = await this.sellerProductService.ownedCompany();
      if (productId)
        this.edit(await firstValueFrom(this.sellerProductService.getProduct(productId)));
      else this.form = { ...emptyProduct(), companyId: company.id, status: 'draft' };
      if (session.featureType === 'seller-assistant') {
        const draft = aiRecord(output['draft']);
        const categories = await firstValueFrom(this.productService.getCategories());
        this.form.name = aiText(draft['name'], 120);
        this.form.description = aiText(draft['description'], 1800);
        if (
          categories.some((c) => c.id === draft['categoryId'] && (!c.type || c.type === 'product'))
        )
          this.form.categoryId = String(draft['categoryId']);
        if (draft['offerType'] === 'sale' || draft['offerType'] === 'rent')
          this.form.offerType = draft['offerType'];
        if (draft['specifications'] && typeof draft['specifications'] === 'object')
          this.specificationsText = Object.entries(draft['specifications'])
            .filter(([k, v]) => !k.startsWith('_') && typeof v === 'string')
            .map(([k, v]) => `${k}: ${v}`)
            .join('\n');
        const words = aiTexts(draft['keywords']);
        if (words.length) this.specificationsText += '\nKeywords: ' + words.join(', ');
        if (['new', 'good', 'used', 'worn'].includes(String(draft['condition'])))
          this.form.condition = String(draft['condition']);
        const price = Number(draft['suggestedPrice']);
        if (draft['suggestedPrice'] !== null && Number.isFinite(price) && price > 0) {
          if (this.form.offerType === 'sale') this.form.salePrice = price;
          else this.form.dailyRentalPrice = price;
        }
      } else if (session.featureType === 'condition-check') {
        const condition = Array.isArray(output['findings']) ? output['findings'][0] : null;
        if (
          !['new', 'good', 'used', 'worn'].includes(String(condition)) ||
          Number(output['confidence']) < 0.5
        )
          throw new Error('Condition is uncertain. Inspect the equipment and enter it manually.');
        this.form.condition = String(condition);
      } else {
        const pricing = aiRecord(output['pricing']);
        const price = Number(pricing['suggested']);
        if (pricing['suggested'] === null || !Number.isFinite(price) || price <= 0)
          throw new Error('There is not enough comparable price data for an estimate.');
        if (this.form.offerType === 'sale') this.form.salePrice = price;
        else this.form.dailyRentalPrice = price;
      }
      this.message.set(
        'AI suggestions copied for review. Nothing has been published or saved yet.',
      );
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not apply this AI suggestion.');
    }
  }
  remove(product: Product): void {
    if (!product.id || this.deletingId()) return;
    this.deletingId.set(product.id);
    this.requests.add(
      this.sellerProductService.deleteProduct(product.id).subscribe({
        next: () => {
          this.products.update((products) => products.filter((item) => item.id !== product.id));
          this.deletingId.set('');
          if (this.editingId === product.id) this.cancel();
          this.message.set('Product archived. Historical transactions are preserved.');
        },
        error: () => {
          this.deletingId.set('');
          this.error.set('Could not delete this product.');
        },
      }),
    );
  }
}
