import { newestFirst } from '@core/models/newest-first';
import { MemberFiveDataService } from '../../../services/data-access/member-five-data.service';
import { ServiceWishlistService } from '../../../services/data-access/service-wishlist.service';
import { Offering } from '../../../services/data-access/offering.model';
import { Component, OnInit, signal, inject } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { ProductService } from '../../data-access/product.service';
import { getProductImage, Product, WishlistItem } from '../../data-access/marketplace.models';

@Component({ selector: 'app-wishlist', standalone: false, templateUrl: './wishlist.html' })
export class WishlistComponent implements OnInit {
  products = signal<Product[]>([]);
  services=signal<Offering[]>([]);private saved=inject(ServiceWishlistService);private serviceApi=inject(MemberFiveDataService);
  async removeService(id:string){try{await this.saved.remove(id);this.services.update(items=>items.filter(i=>i.id!==id));}catch{this.message.set('Could not remove this service.');}}
  servicePath(s:Offering){return s.kind==='venue'?'/venues':s.kind==='catering'?'/catering':'/services';}
  items = signal<WishlistItem[]>([]);
  message = signal('');
  loading = signal(true);

  constructor(private productService: ProductService, private auth: AuthService) {}

  getImage(product: Product): string { return getProductImage(product); }

  async ngOnInit(): Promise<void> {
    await this.auth.ready;
    try{const all=await this.serviceApi.getOfferings();const ids=this.saved.ids();this.services.set(all.filter(s=>ids.includes(s.id)));}catch{this.message.set('Could not load saved services.');}
    this.productService.getWishlist().subscribe({
      next: (items) => {
        const customerItems = items.filter((item) => item.customerId === this.auth.profile()?.id);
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
        this.products.set(newestFirst(this.items()).flatMap((item) => allProducts.filter((product) => product.id === item.productId)));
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
