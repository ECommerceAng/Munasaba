import { ChangeDetectorRef, Component, OnInit } from '@angular/core';

import { Order } from '../../data-access/order';
import { OrdersService } from '../../data-access/orders-service';
import { orderStatusLabels, orderPaymentLabels } from '../../data-access/order-labels';
import { ShopSession } from '../../data-access/shop-session';
import { shopConfig } from '../../data-access/shop-config';
import { firstValueFrom } from 'rxjs';

@Component({
  selector: 'app-my-orders',
  standalone: false,
  templateUrl: './my-orders.html',
  styleUrl: './my-orders.scss',
})
export class MyOrders implements OnInit {
  orders: Order[] = [];
  isLoading: boolean = false;
  errorMessage: string = '';
  searchText: string = '';
  selectedFilter: string = 'all';

  // معرّف المستخدم التجريبي في ملف توزيع الـAPI.
  readonly previewMode: boolean = shopConfig.previewMode;

  readonly filters = [
    { value: 'all', label: 'كل الطلبات' },
    { value: 'active', label: 'قيد التنفيذ' },
    { value: 'delivered', label: 'المكتملة' },
    { value: 'cancelled', label: 'الملغاة' },
  ];

  readonly statusLabels = orderStatusLabels;
  readonly paymentLabels = orderPaymentLabels;

  constructor(
    private readonly ordersService: OrdersService,
    private readonly changeDetector: ChangeDetectorRef,
    private readonly session: ShopSession,
  ) {}

  ngOnInit(): void {
    this.loadOrders();
  }

  async loadOrders(): Promise<void> {
    this.isLoading = true;
    this.errorMessage = '';

    try {
      const user = await this.session.getUser();
      this.orders = await firstValueFrom(this.ordersService.getOrders(user.id));
    } catch (error) {
      this.errorMessage = error instanceof Error ? error.message : 'تعذر تحميل الطلبات.';
    } finally {
      this.isLoading = false;
      this.changeDetector.markForCheck();
    }
  }

  get activeOrdersCount(): number {
    return this.orders.filter((order) => {
      return order.orderStatus !== 'delivered' && order.orderStatus !== 'cancelled';
    }).length;
  }

  get deliveredOrdersCount(): number {
    return this.orders.filter((order) => {
      return order.orderStatus === 'delivered';
    }).length;
  }

  get filteredOrders(): Order[] {
    const searchText = this.searchText.trim().toLowerCase();

    return this.orders.filter((order) => {
      if (this.selectedFilter === 'active') {
        if (order.orderStatus === 'delivered' || order.orderStatus === 'cancelled') {
          return false;
        }
      } else if (this.selectedFilter !== 'all') {
        if (order.orderStatus !== this.selectedFilter) {
          return false;
        }
      }

      const matchesOrderNumber = order.orderNumber.toLowerCase().includes(searchText);
      const matchesProduct = order.items.some((item) => {
        return item.productName.toLowerCase().includes(searchText);
      });

      return matchesOrderNumber || matchesProduct;
    });
  }

  resetFilters(): void {
    this.searchText = '';
    this.selectedFilter = 'all';
  }
}
