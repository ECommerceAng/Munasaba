import { Component, DestroyRef, HostListener, inject } from '@angular/core';
import { Router } from '@angular/router';
import { OrdersApiService } from '@core/api/orders-api.service';
import { ShopPage } from '../../shop/pages/shop-page';

@Component({
  selector: 'app-sales-orders',
  standalone: false,
  templateUrl: '../../shop/pages/shop-page.html',
  styleUrls: ['../../shop/pages/shop-page.scss', './sales-orders.scss'],
})
export class SalesOrders extends ShopPage {
  private readonly sellerOrdersApi = inject(OrdersApiService);
  private readonly sellerOrdersRouter = inject(Router);
  private readonly sellerOrdersLifecycle = inject(DestroyRef);
  private refreshingPayments = false;
  private alive = true;

  override async ngOnInit(): Promise<void> {
    let timer: ReturnType<typeof setInterval> | undefined;
    this.sellerOrdersLifecycle.onDestroy(() => { this.alive = false; if (timer) clearInterval(timer); });
    await super.ngOnInit();
    if (!this.alive) return;
    timer = setInterval(() => void this.refreshPaymentStatus(), 20000);
  }

  @HostListener('window:focus')
  @HostListener('document:visibilitychange')
  async refreshPaymentStatus(): Promise<void> {
    if (!this.alive || document.visibilityState === 'hidden' || this.loading() || this.busy() ||
        this.refreshingPayments || !['orders', 'detail'].includes(this.view)) return;
    const actorId = this.auth.profile()?.id;
    if (!actorId) return;
    const url = this.sellerOrdersRouter.url;
    this.refreshingPayments = true;
    try {
      const orders = await this.sellerOrdersApi.mine(true);
      if (this.alive && this.auth.profile()?.id === actorId && this.sellerOrdersRouter.url === url)
        this.orders.set(orders);
    } catch (error) {
      if (this.alive && this.auth.profile()?.id === actorId && this.sellerOrdersRouter.url === url)
        this.error.set(error instanceof Error ? error.message : 'Could not refresh order payment status.');
    } finally { this.refreshingPayments = false; }
  }
}
