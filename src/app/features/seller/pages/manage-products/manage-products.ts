import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AiSessionsApiService } from '@core/api/ai-sessions-api.service';
import { EquipmentAiService } from '../../../ai/data-access/equipment-ai.service';
import { aiRecord, aiText, aiTexts } from '../../../ai/data-access/equipment-ai.models';
import { Component, OnDestroy, OnInit, signal, inject } from '@angular/core';
import { Subscription } from 'rxjs';
import { NgForm } from '@angular/forms';
import { hasProductName, MarketplaceCompany, Product, ProductCategory } from '../../../marketplace/data-access/marketplace.models';
import { ProductService } from '../../../marketplace/data-access/product.service';
import { inventoryCounts } from '../../data-access/inventory.models';
import { SellerProductService } from '../../data-access/seller-product.service';
import { ConfirmationService } from '@shared/components/confirmation-dialog/confirmation.service';

const emptyProduct = (): Product => ({ clientRequestId: crypto.randomUUID(), status: 'active', deliveryFee: 0, securityDeposit: 0, rentalTerms: {minimumDays: 1}, name: '', company: '', companyId: '', categoryId: '', category: '', location: '', description: '', imageUrl: '', salePrice: 0, dailyRentalPrice: 0, weeklyRentalPrice: 0, quantity: 0, totalQuantity: 0, soldQuantity: 0, rentedQuantity: 0, condition: '', rating: 0, offerType: 'sale' });

@Component({ selector: 'app-manage-products', standalone: false, templateUrl: './manage-products.html', styleUrls: ['./manage-products.scss'] })
export class ManageProductsComponent implements OnInit, OnDestroy {
  private readonly equipmentAi = inject(EquipmentAiService);
  private readonly confirmation = inject(ConfirmationService);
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
  additionalPhotos = '';
  minimumRentalDays = 1;
  rentalNotes = '';
  specificationsText = '';
  counts = inventoryCounts;
  private requests = new Subscription();
  constructor(private sellerProductService: SellerProductService, private productService: ProductService, private route: ActivatedRoute, private aiHistory: AiSessionsApiService) {}
  ngOnInit(): void {
    this.load();
    const aiSession = this.route.snapshot.queryParamMap.get('aiSession');
    if (aiSession) void this.applyAiSession(aiSession);
    this.sellerProductService.ownedCompany().then(company => { this.companies.set([{id: company.id, name: company.name, category: '', location: '', description: company.description}]); this.form.companyId = company.id; }).catch(e => this.error.set(e.message));
    this.requests.add(this.productService.getCategories().subscribe({ next: (items) => this.categories.set(items.filter(c => !c.type || c.type === 'product')), error: () => this.error.set('Could not load categories. Reload the page to try again.') }));
  }
  ngOnDestroy(): void { this.requests.unsubscribe(); }
  load(): void {
    this.loading.set(true);
    this.requests.add(this.sellerProductService.getProducts().subscribe({
      next: (items) => { this.products.set(items); this.loading.set(false); },
      error: () => { this.error.set('Could not load products. Please try again.'); this.loading.set(false); },
    }));
  }
  companyName(product: Product): string { return this.companies().find((company) => company.id === product.companyId)?.name || product.company || 'Company unavailable'; }
  categoryName(product: Product): string { return this.categories().find((category) => category.id === product.categoryId)?.name || product.category || 'Category unavailable'; }
  edit(product: Product): void {
    this.editingId = product.id || '';
    this.additionalPhotos = (Array.isArray(product.images) ? product.images.slice(1) : []).join('\n');
    this.minimumRentalDays = typeof product.rentalTerms === 'object' ? Number(product.rentalTerms?.['minimumDays']) || 1 : 1;
    this.rentalNotes = typeof product.rentalTerms === 'string' ? product.rentalTerms : String(product.rentalTerms?.['terms'] || '');
    this.specificationsText = typeof product.specifications === 'string' ? product.specifications : Object.entries(product.specifications || {}).filter(([key])=>key!=='_inventoryTracking').map(([k,v]) => `${k}: ${v}`).join('\n');
    const image = Array.isArray(product.images) ? product.images[0] : product.images;
    this.form = { ...product, imageUrl: image || product.imageUrl || '', quantity: this.counts(product).available,
      offerType: product.offerType === 'rent' ? 'rent' : 'sale' };
    this.message.set('');
    this.error.set('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  cancel(productForm?: NgForm): void {
    this.editingId = '';
    this.additionalPhotos = this.rentalNotes = this.specificationsText = ''; this.minimumRentalDays = 1;
    this.form = { ...emptyProduct(), companyId: this.companies()[0]?.id || '' };
    productForm?.resetForm(this.form);
  }
  save(productForm?: NgForm): void {
    if (this.saving()) return;
    this.error.set('');
    if (this.form.status === 'active' && !this.form.condition.trim()) {
      this.error.set('Confirm the actual equipment condition before publishing.'); return;
    }
    const company = this.companies().find((item) => item.id === this.form.companyId);
    const category = this.categories().find((item) => item.id === this.form.categoryId);
    const quantity = Number(this.form.quantity);
    const prices = this.form.offerType === 'sale' ? [this.form.salePrice] : [this.form.dailyRentalPrice, this.form.weeklyRentalPrice];
    if (productForm?.invalid || !hasProductName(this.form) || !company || !category || !['sale', 'rent'].includes(this.form.offerType) ||
      !Number.isSafeInteger(quantity) || quantity < 0 || prices.some((price) => !Number.isFinite(Number(price)) || Number(price) < 0)) {
      this.error.set('Enter a product name, company, category, valid prices, and a whole available quantity.');
      return;
    }
    if (this.form.offerType === 'rent' && (!Number.isSafeInteger(this.minimumRentalDays) || this.minimumRentalDays < 1)) {this.error.set('Use a whole minimum duration of at least one day.'); return;}
    if ((this.form.availabilityStart && this.form.availabilityEnd && this.form.availabilityEnd < this.form.availabilityStart) || [this.form.deliveryFee, this.form.securityDeposit].some(p => !Number.isFinite(Number(p)) || Number(p) < 0)) {this.error.set('Check the fees and availability dates.'); return;}
    const stock = inventoryCounts(this.form);
    const imageUrl = this.form.imageUrl.trim();
    const product: Product = { ...this.form, name: this.form.name.trim(), company: company.name, category: category.name,
      quantity, totalQuantity: quantity + stock.sold + stock.rented + stock.reserved, soldQuantity: Number(this.form.soldQuantity || 0), rentedQuantity: stock.rented,
      deliveryFee: Number(this.form.deliveryFee || 0), securityDeposit: Number(this.form.securityDeposit || 0),
      imageUrl, images: [...new Set([imageUrl,...this.additionalPhotos.split(/\r?\n/)].map(s => s.trim()).filter(Boolean))],
      specifications: typeof this.form.specifications === 'object' && this.form.specifications?.['_inventoryTracking'] ? {details:this.specificationsText.trim(),_inventoryTracking:this.form.specifications['_inventoryTracking']} : this.specificationsText.trim(), rentalTerms: {minimumDays: this.minimumRentalDays, terms: this.rentalNotes.trim()},
      salePrice: this.form.offerType === 'sale' ? Number(this.form.salePrice) : 0,
      dailyRentalPrice: this.form.offerType === 'rent' ? Number(this.form.dailyRentalPrice) : 0,
      weeklyRentalPrice: this.form.offerType === 'rent' ? Number(this.form.weeklyRentalPrice) : 0 };
    const wasEditing = !!this.editingId;
    const request = wasEditing ? this.sellerProductService.updateProduct(this.editingId, product) : this.sellerProductService.addProduct(product);
    this.saving.set(true);
    this.requests.add(request.subscribe({
      next: () => {
        this.cancel(productForm);
        this.saving.set(false);
        this.message.set(wasEditing ? 'Product updated.' : 'Product added.');
        this.load();
      },
      error: (e) => { this.saving.set(false); this.error.set(e.message || 'Could not save this product. Please try again.'); },
    }));
  }
  private async applyAiSession(id: string): Promise<void> {
    try {
      const session = await firstValueFrom(this.aiHistory.getMine(id));
      if (!['seller-assistant','condition-check','dynamic-pricing','image-enhancer'].includes(session.featureType)) throw new Error('This analysis cannot be applied to a product form.');
      const source = aiRecord(session.input); const output = aiRecord(session.output);
      const productId = this.route.snapshot.queryParamMap.get('productId') || '';
      if (String(source['productId'] || '') !== productId) throw new Error('This analysis belongs to a different product.');
      const company = await this.sellerProductService.ownedCompany();
      if (productId) this.edit(await firstValueFrom(this.sellerProductService.getProduct(productId)));
      else this.form = {...emptyProduct(),companyId:company.id,status:'draft'};
      if (session.featureType === 'seller-assistant') {
        const draft = aiRecord(output['draft']);const categories = await firstValueFrom(this.productService.getCategories());
        this.form.name = aiText(draft['name'],120);this.form.description = aiText(draft['description'],1800);
        if (categories.some(c=>c.id===draft['categoryId'] && (!c.type || c.type==='product'))) this.form.categoryId=String(draft['categoryId']);
        if (draft['offerType']==='sale' || draft['offerType']==='rent') this.form.offerType=draft['offerType'];
        if (draft['specifications'] && typeof draft['specifications']==='object') this.specificationsText=Object.entries(draft['specifications']).filter(([k,v])=>!k.startsWith('_')&&typeof v==='string').map(([k,v])=>`${k}: ${v}`).join('\n');
        const words=aiTexts(draft['keywords']);if(words.length)this.specificationsText+='\nKeywords: '+words.join(', ');
        // A visual draft cannot establish newness or actual condition. Preserve confirmed existing data only.
        if (!productId) this.form.condition = '';
        const price=Number(draft['suggestedPrice']);if(draft['suggestedPrice']!==null && Number.isFinite(price) && price>0){if(this.form.offerType==='sale')this.form.salePrice=price;else this.form.dailyRentalPrice=price;}
      } else if (session.featureType === 'condition-check') {
        const condition = Array.isArray(output['findings']) ? output['findings'][0] : null;
        if(!['good','used','worn'].includes(String(condition)) || Number(output['confidence'])<.5)throw new Error('Condition is uncertain. Inspect the equipment and enter it manually.');
        this.form.condition=String(condition);
      } else if (session.featureType === 'dynamic-pricing') {
        const pricing=aiRecord(output['pricing']);const price=Number(pricing['suggested']);
        if(pricing['suggested']===null || !Number.isFinite(price) || price<=0)throw new Error('There is not enough comparable price data for an estimate.');
        if(this.form.offerType==='sale')this.form.salePrice=price;else this.form.dailyRentalPrice=price;
      }
      const photo = this.equipmentAi.takePhoto(id, productId);
      if (photo) this.form.imageUrl = photo;
      if (session.featureType === 'image-enhancer' && !photo)
        throw new Error('The temporary photo is no longer available. Return to the photo enhancer and attach it again.');
      this.message.set('AI suggestions copied for review. Nothing has been published or saved yet.');
    } catch(e) {this.error.set(e instanceof Error?e.message:'Could not apply this AI suggestion.');}
  }
  async remove(product: Product): Promise<void> {
    if (!product.id || this.deletingId()) return;
    if (!(await this.confirmation.confirm({ title: `Archive “${product.name}”?`, message: 'The product will be hidden from customers. Historical transactions will be preserved.', confirmLabel: 'Archive', tone: 'warning' }))) return;
    this.deletingId.set(product.id);
    this.requests.add(this.sellerProductService.deleteProduct(product.id).subscribe({
      next: () => { this.products.update((products) => products.filter((item) => item.id !== product.id)); this.deletingId.set(''); if (this.editingId === product.id) this.cancel(); this.message.set('Product archived. Historical transactions are preserved.'); },
      error: () => { this.deletingId.set(''); this.error.set('Could not delete this product.'); },
    }));
  }
}
