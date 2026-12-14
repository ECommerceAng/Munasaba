import { ChangeDetectorRef, Component, OnInit, signal, ElementRef, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { CheckoutService, money } from '../../data-access/checkout-service';
import { Order } from '../../data-access/order';
import { shopConfig } from '../../data-access/shop-config';
import { PaypalReceipt } from '../../components/paypal-button/paypal-button';

@Component({
  selector: 'app-payment',
  standalone: false,
  templateUrl: './payment.html',
  styleUrl: './payment.scss',
})
export class Payment implements OnInit {
  readonly simulation = shopConfig.simulatePayments;
  readonly orders = signal<Order[]>([]);
  readonly isLoading = signal<boolean>(true);
  readonly isBusy = signal<boolean>(false);
  readonly errorMessage = signal<string>('');
  conversionRate: number = shopConfig.paypalDemoUsdPerJod;
  readonly paypalOpen = signal<boolean>(false);
  paymentMethod: 'card' | 'paypal' = this.simulation ? 'card' : 'paypal';
  readonly paymentConfirmed = signal(true);
  @ViewChild('paymentDialog') paymentDialog?: ElementRef<HTMLDialogElement>;

  requestPayment(): void {
    if (!this.isBusy() && this.orders().length > 0 && !this.canRecover) {
      this.paymentDialog?.nativeElement.showModal();
    }
  }

  confirmPayment(): void {
    this.paymentDialog?.nativeElement.close();
    this.paymentConfirmed.set(true);
  }

  private readonly receipt = signal<PaypalReceipt | null>(null);

  constructor(
    private readonly checkoutService: CheckoutService,
    private readonly router: Router,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.isLoading.set(true);
    try {
      this.orders.set(await this.checkoutService.getGroupOrders());
      const savedReceipt = sessionStorage.getItem('munasaba.paypalReceipt');
      if (savedReceipt) {
        const saved = JSON.parse(savedReceipt) as { groupId: string; receipt: PaypalReceipt };
        if (
          saved.groupId === this.checkoutService.groupId &&
          typeof saved.receipt?.transactionId === 'string' &&
          Number.isFinite(saved.receipt.amountUsd) &&
          saved.receipt.amountUsd > 0
        ) {
          this.receipt.set(saved.receipt);
        }
      }
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : 'تعذر تحميل الدفع.');
    } finally {
      this.isLoading.set(false);
      this.changeDetector.markForCheck();
    }
  }

  get total(): number {
    return money(this.orders().reduce((sum, order) => sum + order.totalPrice, 0));
  }
  get amountUsd(): number {
    return money(this.total * this.conversionRate);
  }
  get hasSavedPayment(): boolean {
    return this.orders().some((order) => order.payment.status === 'paid');
  }

  readonly preparePaypal = async (): Promise<number> => {
    if (this.isBusy() || this.receipt() || this.paypalOpen()) {
      throw new Error('يجري حفظ الدفع، انتظر أو أكمل التحديث.');
    }
    if (!Number.isFinite(this.conversionRate) || this.conversionRate <= 0) {
      throw new Error('أدخل معامل تحويل تجريبي موجبًا.');
    }
    const orders = await this.checkoutService.validatePayment();
    this.orders.set(orders);
    this.paypalOpen.set(true);
    this.errorMessage.set('');
    this.changeDetector.markForCheck();
    return this.amountUsd;
  };

  async approved(receipt: PaypalReceipt): Promise<void> {
    this.receipt.set(receipt);
    this.paypalOpen.set(false);
    sessionStorage.setItem(
      'munasaba.paypalReceipt',
      JSON.stringify({ groupId: this.checkoutService.groupId, receipt }),
    );
    await this.complete();
  }

  async complete(): Promise<void> {
    if (this.isBusy()) {
      return;
    }
    this.isBusy.set(true);
    this.errorMessage.set('');
    try {
      let receipt = this.receipt();
      if (!receipt) {
        const saved = this.orders().find(
          (order) => order.payment.transactionId && order.payment.amountUsd,
        );
        if (saved) {
          receipt = {
            transactionId: saved.payment.transactionId!,
            amountUsd: saved.payment.amountUsd!,
          };
        }
      }
      if (!receipt) {
        throw new Error('لا توجد نتيجة دفع محفوظة لإكمالها.');
      }
      await this.checkoutService.savePayment(receipt.transactionId, receipt.amountUsd);
      sessionStorage.removeItem('munasaba.paypalReceipt');
      await this.router.navigate(['/shop/confirmation'], {
        queryParams: { group: this.checkoutService.groupId },
      });
    } catch (error) {
      this.errorMessage.set((this.simulation ? 'استخدم إكمال التحديث دون دفع تجريبي جديد. ' : 'إذا أكملت PayPal، استخدم إكمال التحديث دون دفع جديد. ') +
        (error instanceof Error ? error.message : 'تعذر حفظ النتيجة.'));
      this.orders.set(await this.checkoutService.getGroupOrders().catch(() => this.orders()));
    } finally {
      this.isBusy.set(false);
      this.changeDetector.markForCheck();
    }
  }

  failed(message: string): void {
    this.paypalOpen.set(false);
    this.errorMessage.set(message);
    this.changeDetector.markForCheck();
  }
  cancelled(): void {
    this.paypalOpen.set(false);
    this.errorMessage.set('ألغيت نافذة PayPal. الطلب ما زال بانتظار الدفع.');
    this.changeDetector.markForCheck();
  }
  get canRecover(): boolean {
    return this.receipt() !== null || this.hasSavedPayment;
  }
}
