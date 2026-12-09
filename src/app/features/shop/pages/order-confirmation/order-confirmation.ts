import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Order } from '../../data-access/order';
import { CheckoutService } from '../../data-access/checkout-service';

@Component({
  selector: 'app-order-confirmation',
  standalone: false,
  templateUrl: './order-confirmation.html',
  styleUrl: './order-confirmation.scss',
})
export class OrderConfirmation implements OnInit {
  orders: Order[] = [];
  isLoading: boolean = true;
  errorMessage: string = '';

  constructor(
    private readonly route: ActivatedRoute,
    private readonly checkoutService: CheckoutService,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    void this.load();
  }
  async load(): Promise<void> {
    try {
      this.orders = await this.checkoutService.getGroupOrders(
        this.route.snapshot.queryParamMap.get('group') || '',
      );
    } catch (error) {
      this.errorMessage = error instanceof Error ? error.message : 'تعذر تحميل التأكيد.';
    } finally {
      this.isLoading = false;
      this.changeDetector.markForCheck();
    }
  }
  get isPaid(): boolean {
    return this.orders.length > 0 && this.orders.every((order) => order.payment.status === 'paid');
  }
}
