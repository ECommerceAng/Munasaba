import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnDestroy,
  Output,
  ViewChild,
  signal,
} from '@angular/core';
import { shopConfig } from '../../data-access/shop-config';
import { SharedModule } from '@shared/shared-module';

export interface PaypalReceipt {
  transactionId: string;
  amountUsd: number;
}
interface PaypalCapture {
  id: string;
  status: string;
  amount: { currency_code: string; value: string };
}
export interface PaypalOrder {
  id: string;
  status: string;
  purchase_units: { payments?: { captures?: PaypalCapture[] } }[];
}
export interface PaypalActions {
  order: {
    create(body: {
      purchase_units: { amount: { currency_code: string; value: string } }[];
    }): Promise<string>;
    capture(): Promise<PaypalOrder>;
  };
}
interface PaypalButtons {
  isEligible(): boolean;
  render(element: HTMLElement): Promise<void>;
  close(): Promise<void>;
}
export interface PaypalSdk {
  Buttons(options: {
    fundingSource?: 'card' | 'paypal';
    style: { shape: string; color: string; layout: string; label: string };
    createOrder(data: unknown, actions: PaypalActions): Promise<string>;
    onApprove(data: { orderID: string }, actions: PaypalActions): Promise<void>;
    onCancel(): void;
    onError(error: unknown): void;
  }): PaypalButtons;
}

let sdkPromise: Promise<PaypalSdk> | null = null;

@Component({ selector: 'app-paypal-button', standalone: true, imports: [SharedModule], templateUrl: './paypal-button.html', styleUrl: './paypal-button.scss' })
export class PaypalButton implements AfterViewInit, OnDestroy {
  @Input({ required: true }) prepare!: () => Promise<number>;
  @Input() fundingSource: 'card' | 'paypal' | 'all' = 'paypal';
  @Output() approved = new EventEmitter<PaypalReceipt>();
  @Output() failed = new EventEmitter<string>();
  @Output() cancelled = new EventEmitter<void>();
  @ViewChild('container', { static: true }) container!: ElementRef<HTMLDivElement>;
  private buttons: PaypalButtons | null = null;
  private expectedAmount: number = 0;
  private destroyed: boolean = false;
  readonly simulation = shopConfig.simulatePayments;
  readonly simulationBusy = signal(false);
  readonly simulationDone = signal(false);
  readonly simulationError = signal('');
  readonly gatewayLoading = signal(true);
  readonly gatewayError = signal('');

  async simulate(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.simulation || this.simulationBusy() || this.simulationDone() || this.destroyed) return;
    this.simulationBusy.set(true);
    this.simulationError.set('');
    try {
      const amount = await this.prepare();
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Invalid payment amount.');
      if (this.destroyed) return;
      this.simulationDone.set(true);
      // Only the order is validated; the hosted PayPal form is not submitted by this button.
      this.approved.emit({ transactionId: `SIM-${crypto.randomUUID()}`, amountUsd: amount });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not complete the payment simulation.';
      this.simulationError.set(message);
      this.failed.emit(message);
    } finally {
      this.simulationBusy.set(false);
    }
  }

  async ngAfterViewInit(): Promise<void> {
    try {
      const paypal = await this.loadSdk();
      if (this.destroyed) {
        return;
      }
      this.buttons = paypal.Buttons({
        ...(this.fundingSource !== 'all' ? { fundingSource: this.fundingSource } : {}),
        style: { shape: 'rect', color: this.fundingSource === 'card' ? 'black' : 'gold', layout: 'vertical', label: 'paypal' },
        createOrder: async (data, actions) => {
          if (this.destroyed || this.simulationBusy() || this.simulationDone()) throw new Error('This payment cannot be submitted again.');
          this.expectedAmount = await this.prepare();
          if (!Number.isFinite(this.expectedAmount) || this.expectedAmount <= 0) {
            throw new Error('مبلغ التجربة غير صالح.');
          }
          return actions.order.create({
            purchase_units: [
              { amount: { currency_code: 'USD', value: this.expectedAmount.toFixed(2) } },
            ],
          });
        },
        onApprove: async (data, actions) => {
          if (this.simulation) {
            await this.simulate(new Event('submit', { cancelable: true }));
            return;
          }
          const result = await actions.order.capture();
          const captures = result.purchase_units.flatMap((unit) => unit.payments?.captures || []);
          const total = captures.reduce((sum, capture) => sum + Number(capture.amount.value), 0);
          if (
            result.id !== data.orderID ||
            result.status !== 'COMPLETED' ||
            !Number.isFinite(total) ||
            total <= 0 ||
            captures.length === 0 ||
            captures.some(
              (capture) => capture.status !== 'COMPLETED' || capture.amount.currency_code !== 'USD',
            ) ||
            Math.abs(total - this.expectedAmount) > 0.001
          ) {
            throw new Error('تعذر مطابقة نتيجة PayPal مع مبلغ الطلب.');
          }
          this.approved.emit({ transactionId: result.id, amountUsd: total });
        },
        onCancel: () => this.cancelled.emit(),
        onError: (error) => this.gatewayFailed(error),
      });
      if (!this.buttons.isEligible()) {
        throw new Error(this.fundingSource === 'card'
          ? 'الدفع بالبطاقة غير متاح لحساب PayPal Sandbox الحالي. استخدم حساب تاجر تجريبي مؤهلاً أو اختر PayPal.'
          : 'طريقة الدفع هذه غير متاحة لحساب PayPal الحالي.');
      }
      await this.buttons.render(this.container.nativeElement);
    } catch (error) {
      if (!this.destroyed) {
        this.gatewayFailed(error);
      }
    } finally {
      this.gatewayLoading.set(false);
    }
  }

  private gatewayFailed(error: unknown): void {
    if (this.destroyed) return;
    if (this.simulation) this.gatewayError.set('PayPal Sandbox is unavailable. You can still complete the demo payment below.');
    else this.failed.emit(error instanceof Error ? error.message : 'تعذر تحميل PayPal.');
  }

  private loadSdk(): Promise<PaypalSdk> {
    const paypalWindow = window as Window & { paypal?: PaypalSdk };
    if (paypalWindow.paypal) {
      return Promise.resolve(paypalWindow.paypal);
    }
    if (sdkPromise) {
      return sdkPromise;
    }
    sdkPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const clientId = this.simulation ? 'sb' : shopConfig.paypalClientId;
      script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&currency=USD&components=buttons,funding-eligibility&intent=capture&enable-funding=card`;
      script.onload = () => {
        if (paypalWindow.paypal) {
          resolve(paypalWindow.paypal);
        } else {
          sdkPromise = null;
          reject(new Error('تعذر تهيئة أزرار PayPal.'));
        }
      };
      script.onerror = () => {
        script.remove();
        sdkPromise = null;
        reject(new Error('تعذر تحميل PayPal. تحقق من الاتصال ثم أعد فتح الصفحة.'));
      };
      document.head.appendChild(script);
    });
    return sdkPromise;
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    void this.buttons?.close();
  }
}
