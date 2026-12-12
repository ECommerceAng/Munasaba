import { SandboxPaymentDialog } from '@shared/components/sandbox-payment-dialog';
import { RfqsApiService } from '@core/api/rfqs-api.service';
import { ProductRfq } from '@core/models/rfq.model';
import { Component, inject, OnInit, signal, computed, DestroyRef, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { combineLatest, firstValueFrom } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { OrdersApiService } from '@core/api/orders-api.service';
import { CartItem, SalesOrder, OrderStatus, nextOrderStatuses, sameCartItem } from '@core/models/order.model';
import { ProductService } from '../../marketplace/data-access/product.service';
import { getProductImage, Product } from '../../marketplace/data-access/marketplace.models';
import { CartService } from '../data-access/cart.service';
import { RentalService } from '../../rentals/data-access/rental.service';
import { calculateRentalQuote, RentalProduct, StockReservation } from '../../rentals/data-access/rental-quote';

@Component({ selector: 'app-shop-page', standalone: false, templateUrl: './shop-page.html', styleUrls: ['./shop-page.scss'] })
export class ShopPage implements OnInit {
  @ViewChild(SandboxPaymentDialog) paymentDialog!: SandboxPaymentDialog;
  readonly auth = inject(AuthService);
  readonly cart = inject(CartService);
  private api = inject(OrdersApiService);
  private quotesApi = inject(RfqsApiService);
  readonly quotes = signal<ProductRfq[]>([]);
  quoteProduct = this.routeProduct();
  quoteQuantity = 1;
  requirements = '';
  quoteDrafts: Record<string, NonNullable<ProductRfq['quote']>> = {};
  private routeProduct() {
    return inject(ActivatedRoute).snapshot.queryParamMap.get('productId') || '';
  }
  private productsApi = inject(ProductService);
  private rentalsApi = inject(RentalService);
  private rentalProducts = signal<RentalProduct[]>([]);
  private reservations = signal<StockReservation[]>([]);
  readonly rentalError = signal('');
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  get view(): string {
    return this.route.snapshot.data['view'];
  }
  readonly seller = !!this.route.snapshot.data['seller'];
  get id() {
    return this.route.snapshot.paramMap.get('id');
  }
  get group() {
    return this.route.snapshot.queryParamMap.get('group');
  }
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly products = signal<Product[]>([]);
  readonly orders = signal<SalesOrder[]>([]);
  selected() {
    return this.orders().find((o) => o.id === this.id);
  }
  visibleOrders() {
    return this.group
      ? this.orders().filter((o) => o.checkoutGroupId === this.group)
      : this.orders();
  }
  readonly quantityDrafts = signal<Record<string, number | null>>({});
  readonly quantityPending = computed(() => Object.keys(this.quantityDrafts()).length > 0);
  private quantityTimer?: ReturnType<typeof setTimeout>;
  private quantityOwner = '';
  quantityKey(productId: string, eventId: string | null): string {
    return JSON.stringify([productId, eventId]);
  }
  trackCartRow = (_index: number, row: { productId: string; eventId: string | null }) =>
    this.quantityKey(row.productId, row.eventId);
  readonly rows = computed(() =>
    this.cart.items().map((i) => {
      const draft = this.quantityDrafts()[this.quantityKey(i.productId, i.eventId)];
      return {
        ...i,
        quantity: Number.isSafeInteger(draft) && draft! > 0 ? draft! : i.quantity,
        product: this.products().find((p) => p.id === i.productId),
      };
    }),
  );
  isRental(item: CartItem): boolean {
    return item.offerType === 'rent' || this.products().find((p) => p.id === item.productId)?.offerType === 'rent';
  }
  readonly saleRows = computed(() => this.rows().filter((item) => !this.isRental(item)));
  readonly rentalRows = computed(() => this.rows().filter((item) => this.isRental(item)).map((item) => {
    const equipment = this.rentalProducts().find((p) => p.id === item.productId);
    const otherCartReservations: StockReservation[] = this.rows()
      .filter((other) => this.isRental(other) && other.productId === item.productId && !sameCartItem(other, item) && other.startDate && other.endDate)
      .map((other) => ({ productId: item.productId, companyId: equipment?.companyId || '', startDate: other.startDate!, endDate: other.endDate!, quantity: other.quantity, kind: 'rental' }));
    const quote = equipment && !this.rentalError() && item.startDate && item.endDate
      ? calculateRentalQuote(equipment, [...this.reservations(), ...otherCartReservations], { startDate: item.startDate, endDate: item.endDate }, item.quantity) : null;
    return { ...item, equipment, quote };
  }));
  readonly subtotal = computed(() =>
    this.saleRows().reduce((sum, i) => sum + (i.product?.salePrice || 0) * i.quantity, 0),
  );
  readonly delivery = computed(() => {
    const fees = new Map<string, number>();
    this.saleRows().forEach((i) => {
      const key = `${i.product?.companyId}:${i.eventId}`;
      fees.set(key, Math.max(fees.get(key) || 0, Number(i.product?.deliveryFee) || 0));
    });
    return [...fees.values()].reduce((sum, value) => sum + value, 0);
  });
  readonly revenue = computed(() =>
    this.orders()
      .filter(
        (o) => o.payment?.status === 'paid' && !['cancelled', 'rejected'].includes(o.orderStatus),
      )
      .reduce((sum, o) => sum + Number(o.totalPrice || 0), 0),
  );
  readonly pending = computed(
    () => this.orders().filter((o) => o.orderStatus === 'pending').length,
  );
  address: SalesOrder['deliveryAddress'] = { city: '', street: '', phone: '', contactName: '' };
  accepted = false;
  paymentAccepted = false;
  async ngOnInit() {
    this.destroyRef.onDestroy(() => clearTimeout(this.quantityTimer));
    await this.auth.ready;
    const user = this.auth.profile();
    const saved = user?.addresses?.find((a) => a.isDefault) || user?.addresses?.[0];
    this.address = {
      city: saved?.city || '',
      street: saved?.street || '',
      phone: saved?.phone || user?.phone || '',
      contactName: user?.fullName || '',
    };
    combineLatest([this.route.data, this.route.paramMap, this.route.queryParamMap])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => void this.load());
  }
  async load() {
    this.loading.set(true);
    this.error.set('');
    this.orders.set([]);
    this.quotes.set([]);
    try {
      if (this.view === 'quotes') {
        this.quotes.set(await this.quotesApi.mine(this.seller));
        if (!this.seller) this.products.set(await firstValueFrom(this.productsApi.getProducts()));
        this.quotes().forEach(
          (q) =>
            (this.quoteDrafts[q.id] = q.quote || {
              unitPrice: 0,
              deliveryFee: 0,
              expiresOn: new Date().toLocaleDateString('en-CA'),
              note: '',
            }),
        );
      } else if (['cart', 'checkout'].includes(this.view)) {
        this.products.set(await firstValueFrom(this.productsApi.getProducts()));
        this.rentalError.set('');
        this.rentalProducts.set([]);
        if (this.cart.items().some((item) => this.isRental(item))) {
          try {
            const [products, reservations] = await Promise.all([
              firstValueFrom(this.rentalsApi.loadRentableProducts()),
              firstValueFrom(this.rentalsApi.loadReservations()),
            ]);
            this.reservations.set(reservations);
            this.rentalProducts.set(products);
          } catch { this.rentalError.set('Could not load rental availability. Please refresh your cart.'); }
        }
      } else this.orders.set(await this.api.mine(this.seller));
    } catch (e) {
      this.fail(e);
    } finally {
      this.loading.set(false);
    }
  }
  readonly steps = ['Cart', 'Delivery', 'Payment', 'Done'];
  /** Checkout progress shown above the customer cart flow; 0 hides the stepper. */
  step(): number {
    if (this.seller) return 0;
    return ({ cart: 1, checkout: 2, payment: 3, confirmation: 4 } as Record<string, number>)[this.view] || 0;
  }
  image(product?: Product): string {
    return product ? getProductImage(product) : 'https://placehold.co/160x160?text=Munasaba';
  }
  checkoutReady(): boolean {
    const a = this.address;
    return this.accepted && [a.contactName, a.phone, a.city, a.street].every((value) => !!String(value || '').trim());
  }
  statusTone(status: string): string {
    if (['delivered', 'completed', 'paid'].includes(status)) return 'success';
    if (['cancelled', 'rejected'].includes(status)) return 'danger';
    if (['shipped', 'confirmed', 'processing'].includes(status)) return 'info';
    return 'warning';
  }
  label() {
    return (
      {
        quotes: 'Price requests',
        cart: 'Shopping cart',
        checkout: 'Checkout',
        payment: 'Mock payment',
        confirmation: 'Order confirmation',
        orders: this.seller ? 'Manage orders' : 'My orders',
        detail: 'Order details',
        report: 'Sales report',
      } as Record<string, string>
    )[this.view];
  }
  statuses(order: SalesOrder) {
    return nextOrderStatuses(order, this.seller);
  }
  quantity(productId: string, eventId: string | null, value: number | null) {
    if (this.busy() || this.cart.busy()) return;
    if (!this.quantityPending()) this.quantityOwner = this.auth.profile()?.id || '';
    this.quantityDrafts.update((drafts) => ({
      ...drafts,
      [this.quantityKey(productId, eventId)]: value,
    }));
    this.error.set('');
    clearTimeout(this.quantityTimer);
    this.quantityTimer = setTimeout(() => void this.saveQuantities(), 400);
  }
  async saveQuantities() {
    clearTimeout(this.quantityTimer);
    if (!this.quantityPending()) return;
    if (this.busy() || this.cart.busy()) {
      this.quantityTimer = setTimeout(() => void this.saveQuantities(), 100);
      return;
    }
    if (!this.quantityOwner || this.auth.profile()?.id !== this.quantityOwner) {
      this.quantityDrafts.set({});
      this.error.set('The account changed. Reload your cart.');
      return;
    }
    const drafts = this.quantityDrafts();
    if (Object.values(drafts).some((value) => !Number.isSafeInteger(value) || value! < 1)) {
      this.error.set('Use positive whole quantities.');
      return;
    }
    await this.action(async () => {
      await this.cart.save(
        this.cart
          .items()
          .map((item) => ({
            ...item,
            quantity: this.isRental(item) ? item.quantity : drafts[this.quantityKey(item.productId, item.eventId)] ?? item.quantity,
          })),
      );
      this.quantityDrafts.set({});
    });
  }
  async continueToCheckout() {
    await this.saveQuantities();
    if (!this.quantityPending() && !this.error() && !this.busy() && !this.cart.busy())
      await this.router.navigate(['/shop/checkout']);
  }
  async rentalQuantity(target: CartItem, quantity: number) {
    await this.action(async () => {
      if (this.isRental(target)) { await this.cart.updateRental(target, Number(quantity)); return; }
      await this.cart.save(
        this.cart
          .items()
          .map((i) =>
            sameCartItem(i, target)
              ? { ...i, quantity: Number(quantity) }
              : i,
          ),
      );
    });
  }
  async remove(target: CartItem) {
    await this.action(() => this.cart.remove(target));
  }
  async checkoutRental(item: CartItem) {
    await this.action(async () => {
      if (!item.id) {
        item = { ...item, id: crypto.randomUUID(), offerType: 'rent' };
        const updated = item;
        await this.cart.save(this.cart.items().map((current) => sameCartItem(current, updated) ? updated : current));
      }
      await this.router.navigate(['/rentals', item.productId, 'checkout'], { queryParams: {
        startDate: item.startDate, endDate: item.endDate, quantity: item.quantity,
        eventId: item.eventId, cartItemId: item.id,
      } });
    });
  }
  async checkout() {
    if (!this.accepted) return;
    await this.action(async () => {
      const token = this.cart.token();
      const items = this.saleRows().map(({ product, ...item }) => item);
      if (!items.length) throw new Error('Choose a rental checkout from your cart.');
      const saved = await this.api.checkout(
        items,
        this.address,
        token,
        this.subtotal() + this.delivery(),
      );
      await this.cart.save(this.cart.items().filter((item) => !items.some((purchased) => sameCartItem(item, purchased))));
      if (saved.length === 1) await this.router.navigate(['/shop/payment', saved[0].id]);
      else await this.router.navigate(['/shop/confirmation'], { queryParams: { group: token } });
    });
  }
  async change(order: SalesOrder, status: OrderStatus) {
    await this.action(async () => {
      const saved = await this.api.change(order.id, status, this.seller);
      this.replace(saved);
    });
  }
  async pay(order: SalesOrder) {
    if (!this.paymentAccepted) return;
    await this.action(async () => {
      const payment = this.paymentDialog.open(order.totalPrice, async () => {
        const saved = await this.api.pay(order.id);
        this.replace(saved);
        await this.router.navigate(['/shop/orders', saved.id]);
      });
      this.paymentDialog.entering.set(true);
      await payment;
    });
  }
  async requestQuote() {
    await this.action(async () => {
      await this.quotesApi.request(
        this.quoteProduct,
        Number(this.quoteQuantity),
        this.requirements,
        this.route.snapshot.queryParamMap.get('eventId'),
      );
      this.requirements = '';
      await this.load();
    });
  }
  async sendQuote(quote: ProductRfq) {
    await this.action(async () => {
      await this.quotesApi.quote(quote.id, this.quoteDrafts[quote.id]);
      await this.load();
    });
  }
  async closeQuote(quote: ProductRfq) {
    await this.action(async () => {
      await this.quotesApi.close(quote.id, this.seller);
      await this.load();
    });
  }
  async acceptQuote(quote: ProductRfq) {
    if (!this.accepted) return;
    await this.action(async () => {
      const saved = await this.api.acceptQuote(
        quote.id,
        this.address,
        quote.quote!.unitPrice * quote.quantity + quote.quote!.deliveryFee,
      );
      await this.router.navigate(['/shop/orders', saved.id]);
    });
  }

  private replace(saved: SalesOrder) {
    this.orders.update((items) => items.map((i) => (i.id === saved.id ? saved : i)));
  }
  private fail(e: unknown) {
    this.error.set(e instanceof Error ? e.message : 'The request failed. Please try again.');
  }
  private async action(work: () => Promise<unknown>) {
    if (this.busy() || this.cart.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await work();
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }
}
