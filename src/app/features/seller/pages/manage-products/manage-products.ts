import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { NgForm } from '@angular/forms';
import { hasProductName, MarketplaceCompany, Product, ProductCategory } from '../../../marketplace/data-access/marketplace.models';
import { ProductService } from '../../../marketplace/data-access/product.service';
import { inventoryCounts } from '../../data-access/inventory.models';
import { SellerProductService } from '../../data-access/seller-product.service';

const emptyProduct = (): Product => ({ name: '', company: '', companyId: '', categoryId: '', category: '', location: '', description: '', imageUrl: '', salePrice: 0, dailyRentalPrice: 0, weeklyRentalPrice: 0, quantity: 0, totalQuantity: 0, soldQuantity: 0, rentedQuantity: 0, condition: 'new', rating: 0, offerType: 'sale' });

@Component({ selector: 'app-manage-products', standalone: false, templateUrl: './manage-products.html', styleUrls: ['./manage-products.scss'] })
export class ManageProductsComponent implements OnInit, OnDestroy {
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
  counts = inventoryCounts;
  private requests = new Subscription();
  constructor(private sellerProductService: SellerProductService, private productService: ProductService) {}
  ngOnInit(): void {
    this.load();
    this.requests.add(this.productService.getCompanies().subscribe({ next: (items) => this.companies.set(items), error: () => this.error.set('Could not load companies. Reload the page to try again.') }));
    this.requests.add(this.productService.getCategories().subscribe({ next: (items) => this.categories.set(items), error: () => this.error.set('Could not load categories. Reload the page to try again.') }));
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
    const image = Array.isArray(product.images) ? product.images[0] : product.images;
    this.form = { ...product, imageUrl: image || product.imageUrl || '', quantity: this.counts(product).available,
      offerType: product.offerType === 'rent' ? 'rent' : 'sale' };
    this.message.set('');
    this.error.set('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  cancel(productForm?: NgForm): void {
    this.editingId = '';
    this.form = emptyProduct();
    productForm?.resetForm(this.form);
  }
  save(productForm?: NgForm): void {
    if (this.saving()) return;
    this.error.set('');
    const company = this.companies().find((item) => item.id === this.form.companyId);
    const category = this.categories().find((item) => item.id === this.form.categoryId);
    const quantity = Number(this.form.quantity);
    const prices = this.form.offerType === 'sale' ? [this.form.salePrice] : [this.form.dailyRentalPrice, this.form.weeklyRentalPrice];
    if (productForm?.invalid || !hasProductName(this.form) || !company || !category || !['sale', 'rent'].includes(this.form.offerType) ||
      !Number.isSafeInteger(quantity) || quantity < 0 || prices.some((price) => !Number.isFinite(Number(price)) || Number(price) < 0)) {
      this.error.set('Enter a product name, company, category, valid prices, and a whole available quantity.');
      return;
    }
    const stock = inventoryCounts(this.form);
    const existingImages = Array.isArray(this.form.images) ? this.form.images : this.form.images ? [this.form.images] : [];
    const imageUrl = this.form.imageUrl.trim();
    const product: Product = { ...this.form, name: this.form.name.trim(), company: company.name, category: category.name,
      quantity, totalQuantity: quantity + stock.sold + stock.rented, soldQuantity: stock.sold, rentedQuantity: stock.rented,
      imageUrl, images: imageUrl ? [imageUrl, ...existingImages.slice(1)] : [],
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
      error: () => { this.saving.set(false); this.error.set('Could not save this product. Please try again.'); },
    }));
  }
  remove(product: Product): void {
    if (!product.id || this.deletingId()) return;
    this.deletingId.set(product.id);
    this.requests.add(this.sellerProductService.deleteProduct(product.id).subscribe({
      next: () => { this.products.update((products) => products.filter((item) => item.id !== product.id)); this.deletingId.set(''); if (this.editingId === product.id) this.cancel(); this.message.set('Product deleted.'); },
      error: () => { this.deletingId.set(''); this.error.set('Could not delete this product.'); },
    }));
  }
}
