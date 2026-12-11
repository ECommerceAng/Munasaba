import { Component, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { BundleBookingRequest, MarketplacePackage, PackagesApiService } from '@core/api/packages-api.service';
import { CartService } from '../../shop/data-access/cart.service';
import { ProductService } from '../../marketplace/data-access/product.service';
@Component({
  selector: 'app-packages',
  standalone: false,
  templateUrl: './packages.html',
  styleUrl: './page.scss',
})
export class PackagesPage implements OnInit {
  private api = inject(PackagesApiService);
  readonly auth = inject(AuthService);
  private cart = inject(CartService);
  private catalog = inject(ProductService);
  private router = inject(Router);
  readonly selectedId = inject(ActivatedRoute).snapshot.paramMap.get('id');
  items = signal<MarketplacePackage[]>([]);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly selectedBundle = signal<MarketplacePackage | null>(null);
  readonly success = signal('');
  readonly today = new Date().toLocaleDateString('en-CA');
  request: BundleBookingRequest = { eventType: '', bookingDate: '', startTime: '16:00', endTime: '23:00', guestsCount: 100, location: '', notes: '' };
  query = '';
  async ngOnInit() {
    try {
      this.items.set(await this.api.list());
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not load packages.');
    } finally {
      this.loading.set(false);
    }
  }
  get visible() {
    return this.items().filter(
      (p) =>
        (!this.selectedId || p.id === this.selectedId) &&
        (!this.query ||
          [p.name, p.description, p.company]
            .join(' ')
            .toLowerCase()
            .includes(this.query.toLowerCase())),
    );
  }
  route(p: MarketplacePackage) {
    return p.kind === 'venue' ? '/venues' : p.kind === 'catering' ? '/catering' : '/services';
  }
  async add(p: MarketplacePackage) {
    if (!this.auth.canUseCustomerFeatures()) {
      await this.router.navigate(['/account/login'], {
        queryParams: { returnUrl: '/packages/' + p.id },
      });
      return;
    }
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const current = await firstValueFrom(this.catalog.getProducts());
      const cart = this.cart.items().map((i) => ({ ...i }));
      for (const item of p.products.filter((i) => i.product.offerType === 'sale')) {
        const product = current.find((q) => q.id === item.product.id && q.offerType === 'sale');
        const total =
          cart.filter((i) => i.productId === item.product.id).reduce((n, i) => n + i.quantity, 0) +
          item.quantity;
        if (
          !product ||
          product.stockVerified === false ||
          total > product.quantity ||
          product.salePrice <= 0
        )
          throw new Error('An item is no longer available in the requested quantity.');
        const existing = cart.find((i) => i.offerType !== 'rent' && i.productId === product.id && !i.eventId);
        if (existing) existing.quantity += item.quantity;
        else cart.push({ productId: product.id!, quantity: item.quantity, eventId: null });
      }
      await this.cart.save(cart);
      await this.router.navigate(['/shop/cart']);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not add the collection.');
    } finally {
      this.busy.set(false);
    }
  }
  async requestBundle(p: MarketplacePackage) {
    this.error.set('');
    this.success.set('');
    if (!this.auth.canUseCustomerFeatures()) {
      await this.router.navigate(['/account/login'], { queryParams: { returnUrl: '/packages/' + p.id } });
      return;
    }
    this.request = { ...this.request, eventType: this.request.eventType || 'Wedding / Reception' };
    this.selectedBundle.set(p);
    setTimeout(() => document.getElementById('bundle-request-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }
  async submitBundle() {
    const bundle = this.selectedBundle();
    if (!bundle || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.success.set('');
    try {
      const result = await this.api.requestBundle(bundle.id, this.request);
      this.success.set(`Booking request ${result.bookingNumber} was sent to ${bundle.company}. It includes every service and equipment item in this package.`);
      this.selectedBundle.set(null);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not send this package request.');
    } finally {
      this.busy.set(false);
    }
  }
}
