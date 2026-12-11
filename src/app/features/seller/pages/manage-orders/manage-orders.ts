import { ChangeDetectorRef, Component, OnInit, signal } from '@angular/core';
import { SharedModule } from '@shared/shared-module';
import { firstValueFrom } from 'rxjs';
import { ShopLayout } from '../../../shop/components/shop-layout/shop-layout';
import { Order } from '../../../shop/data-access/order';
import { orderStatusLabels } from '../../../shop/data-access/order-labels';
import { OrdersService } from '../../../shop/data-access/orders-service';
import { ShopSession } from '../../../shop/data-access/shop-session';
import { validDate, today } from '../../../shop/data-access/rfqs-service';

@Component({
  selector: 'app-manage-orders',
  standalone: true,
  imports: [SharedModule, ShopLayout],
  templateUrl: './manage-orders.html',
  styleUrl: './manage-orders.scss',
})
export class ManageOrders implements OnInit {
  readonly orders = signal<Order[]>([]);
  readonly companyName = signal<string>('');
  readonly companyId = signal<string>('');
  selectedStatus: Record<string, string> = {};
  deliveryDates: Record<string, string> = {};
  readonly labels = orderStatusLabels;
  readonly isLoading = signal<boolean>(true);
  readonly isBusy = signal<boolean>(false);
  readonly errorMessage = signal<string>('');
  readonly successMessage = signal<string>('');
  readonly today = today();

  constructor(
    private readonly session: ShopSession,
    private readonly ordersService: OrdersService,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}
  ngOnInit(): void {
    void this.load();
  }
  async load(): Promise<void> {
    try {
      const company = await this.session.getSellerCompany();
      this.companyId.set(company.id);
      this.companyName.set(company.name);
      this.orders.set(await firstValueFrom(this.ordersService.getOrdersByCompany(company.id)));
      for (const order of this.orders()) {
        this.selectedStatus[order.id] = order.orderStatus;
        this.deliveryDates[order.id] = order.deliveryDate || '';
      }
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : 'تعذر تحميل طلبات الشركة.');
    } finally {
      this.isLoading.set(false);
      this.changeDetector.markForCheck();
    }
  }
  nextStatuses(order: Order): string[] {
    if (order.orderStatus === 'confirmed') {
      return order.payment.status === 'paid' ? ['confirmed', 'shipped'] : ['confirmed'];
    }
    if (order.orderStatus === 'shipped') {
      return ['shipped', 'delivered'];
    }
    if (order.orderStatus === 'pending' && order.payment.status !== 'paid') {
      return ['pending', 'cancelled'];
    }
    return [order.orderStatus];
  }
  async save(order: Order): Promise<void> {
    if (this.isBusy()) {
      return;
    }
    this.isBusy.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');
    try {
      const latest = await firstValueFrom(this.ordersService.getOrderById(order.id));
      const company = await this.session.getSellerCompany();
      if (!latest || latest.companyId !== company.id) {
        throw new Error('الطلب غير تابع لشركتك.');
      }
      const next = this.selectedStatus[order.id];
      if (!this.nextStatuses(latest).includes(next)) {
        throw new Error('الحالة تغيّرت أو الانتقال المطلوب غير مسموح. حدّث الصفحة.');
      }
      if ((next === 'shipped' || next === 'delivered') && latest.payment.status !== 'paid') {
        throw new Error('يجب إتمام الدفع أولًا.');
      }
      const date = this.deliveryDates[order.id];
      if (date && !validDate(date)) {
        throw new Error('تاريخ التسليم غير صالح.');
      }
      if (date && date < latest.createdAt.slice(0, 10)) {
        throw new Error('التسليم لا يسبق إنشاء الطلب.');
      }
      const history = [...latest.statusHistory];
      if (next !== latest.orderStatus) {
        history.push({ status: next, at: new Date().toISOString() });
      }
      let payment = latest.payment;
      if (next === 'cancelled') {
        payment = { ...payment, status: 'cancelled' };
      }
      await firstValueFrom(
        this.ordersService.updateOrder(order.id, {
          orderStatus: next,
          deliveryDate: date || null,
          statusHistory: history,
          payment,
        }),
      );
      await this.load();
      this.successMessage.set('تم تحديث الطلب.');
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : 'تعذر تحديث الطلب.');
    } finally {
      this.isBusy.set(false);
      this.changeDetector.markForCheck();
    }
  }
}
