import { Component, OnInit, signal } from '@angular/core';
import { ProductService } from '../../data-access/product.service';
import { getProductImage, Product, WishlistItem } from '../../data-access/marketplace.models';

@Component({ selector: 'app-wishlist', standalone: false, templateUrl: './wishlist.html' })
export class WishlistComponent implements OnInit {
  products = signal<Product[]>([]);
  items = signal<WishlistItem[]>([]);
  message = signal('');
  loading = signal(true);

  constructor(private productService: ProductService) {}

  getImage(product: Product): string { return getProductImage(product); }

  ngOnInit(): void {
    this.productService.getWishlist().subscribe({
      next: (items) => {
        const customerItems = items.filter((item) => item.customerId === 'demo-customer');
        this.items.set(customerItems);
        this.loadProducts();
      },
      error: () => {
        this.message.set('Wishlist resource is unavailable in MockAPI. Check its endpoint.');
        this.loading.set(false);
      },
    });
  }

  private loadProducts(): void {
    this.productService.getProducts().subscribe({
      next: (allProducts) => {
        this.products.set(allProducts.filter((product) => this.items().some((item) => item.productId === product.id)));
        this.loading.set(false);
      },
      error: () => {
        this.message.set('Could not load products.');
        this.loading.set(false);
      },
    });
  }

  remove(product: Product): void {
    const item = this.items().find((entry) => entry.productId === product.id);
    if (!item?.id) return;

    this.productService.removeWishlistItem(item.id).subscribe({
      next: () => {
        this.items.update((items) => items.filter((entry) => entry.id !== item.id));
        this.products.update((products) => products.filter((entry) => entry.id !== product.id));
      },
      error: () => this.message.set('Could not remove this product.'),
    });
  }
}
