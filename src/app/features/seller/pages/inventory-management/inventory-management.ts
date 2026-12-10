import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { Product } from '../../../marketplace/data-access/marketplace.models';
import { inventoryCounts } from '../../data-access/inventory.models';
import { SellerProductService } from '../../data-access/seller-product.service';

@Component({ selector: 'app-inventory-management', standalone: false, templateUrl: './inventory-management.html', styleUrls: ['./inventory-management.scss'] })
export class InventoryManagementComponent implements OnInit, OnDestroy {
  products = signal<Product[]>([]);
  loading = signal(true);
  error = signal('');
  message = signal('');
  savingId = signal('');
  counts = inventoryCounts;
  private requests = new Subscription();

  constructor(private sellerProductService: SellerProductService) {}
  ngOnInit(): void { this.load(); }
  ngOnDestroy(): void { this.requests.unsubscribe(); }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    this.requests.add(this.sellerProductService.getProducts().subscribe({
      next: (products) => { this.products.set(products); this.loading.set(false); },
      error: () => { this.error.set('Could not load inventory. Please try again.'); this.loading.set(false); },
    }));
  }

  updateQuantity(product: Product, value: string): void {
    if (!product.id || this.savingId()) return;
    this.message.set('');
    this.error.set('');
    const quantity = Number(value);
    if (!value.trim() || !Number.isSafeInteger(quantity) || quantity < 0) {
      this.error.set('Enter a whole quantity of zero or more.');
      return;
    }
    this.savingId.set(product.id);
    // Preserve current product fields and counters if another page changed them.
    this.requests.add(this.sellerProductService.getProduct(product.id).subscribe({
      next: (latest) => {
        const stock = inventoryCounts(latest);
        const updated = { ...latest, quantity, totalQuantity: quantity + stock.sold + stock.rented + stock.reserved };
        this.requests.add(this.sellerProductService.updateProduct(product.id!, updated).subscribe({
          next: (saved) => {
            this.products.update((products) => products.map((item) => item.id === product.id ? saved : item));
            this.savingId.set('');
            this.message.set(`Available quantity updated for ${saved.name || 'this product'}.`);
          },
          error: () => this.saveFailed(),
        }));
      },
      error: () => this.saveFailed(),
    }));
  }

  private saveFailed(): void {
    this.savingId.set('');
    this.error.set('Could not update inventory. Please try again.');
  }
}
