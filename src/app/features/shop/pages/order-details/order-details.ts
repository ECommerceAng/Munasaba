import { ChangeDetectorRef, Component, DestroyRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { Subscription } from 'rxjs';
import { ShopSession } from '../../data-access/shop-session';
import { shopConfig } from '../../data-access/shop-config';

import { Order } from '../../data-access/order';
import { orderStatusLabels, orderPaymentLabels } from '../../data-access/order-labels';
import { OrdersService } from '../../data-access/orders-service';

@Component({
  selector: 'app-order-details',
  standalone: false,
  templateUrl: './order-details.html',
  styleUrl: './order-details.scss',
})
export class OrderDetails implements OnInit {
  order: Order | null = null;
  orderId: string = '';
  isLoading: boolean = false;
  errorMessage: string = '';

  readonly previewMode: boolean = shopConfig.previewMode;
  companyName: string = '';
  private loadVersion: number = 0;
  readonly statusLabels = orderStatusLabels;
  readonly paymentLabels = orderPaymentLabels;

  private orderRequest: Subscription | null = null;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly ordersService: OrdersService,
    private readonly changeDetector: ChangeDetectorRef,
    private readonly destroyRef: DestroyRef,
    private readonly session: ShopSession,
  ) {}

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((parameters) => {
      this.orderId = parameters.get('id') || '';
      this.loadOrder();
    });
  }

  async loadOrder(): Promise<void> {
    const loadVersion = ++this.loadVersion;
    // نلغي الطلب السابق إذا انتقل المستخدم إلى طلب آخر قبل وصول الاستجابة.
    if (this.orderRequest) {
      this.orderRequest.unsubscribe();
    }

    this.order = null;
    this.errorMessage = '';

    if (this.orderId.trim() === '') {
      this.isLoading = false;
      return;
    }

    this.isLoading = true;

    let userId: string;
    try {
      const [user, companies] = await Promise.all([
        this.session.getUser(),
        this.session.getCompanies(),
      ]);
      userId = user.id;
      if (loadVersion !== this.loadVersion || this.destroyRef.destroyed) {
        return;
      }
      this.companyName = '';

      this.orderRequest = this.ordersService
        .getOrderById(this.orderId)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (order) => {
            if (order && order.userId === userId) {
              this.order = order;
              this.companyName =
                companies.find((company) => company.id === order.companyId)?.name || '';
            }

            this.isLoading = false;
            this.changeDetector.markForCheck();
          },
          error: () => {
            this.errorMessage = 'تعذر تحميل تفاصيل الطلب. تحقق من الاتصال وحاول مرة أخرى.';
            this.isLoading = false;
            this.changeDetector.markForCheck();
          },
        });
    } catch (error) {
      if (loadVersion !== this.loadVersion || this.destroyRef.destroyed) {
        return;
      }
      this.errorMessage = error instanceof Error ? error.message : 'تعذر تحميل بيانات الحساب.';
      this.isLoading = false;
      this.changeDetector.markForCheck();
    }
  }
}
