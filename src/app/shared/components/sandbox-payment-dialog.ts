import { Component, ElementRef, OnDestroy, ViewChild, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { PaypalButton, PaypalReceipt } from '../../features/shop/components/paypal-button/paypal-button';
import { shopConfig } from '../../features/shop/data-access/shop-config';

@Component({
  selector: 'app-sandbox-payment-dialog',
  standalone: true,
  imports: [DecimalPipe, PaypalButton],
  templateUrl: './sandbox-payment-dialog.html',
  styleUrl: './sandbox-payment-dialog.scss',
})
export class SandboxPaymentDialog implements OnDestroy {
  readonly simulation = shopConfig.simulatePayments;
  @ViewChild('dialog', { static: true }) dialog!: ElementRef<HTMLDialogElement>;
  readonly active = signal(false);
  readonly entering = signal(false);
  readonly paymentMethod = signal<'card' | 'paypal'>('card');
  readonly saving = signal(false);
  readonly receipt = signal<PaypalReceipt | null>(null);
  readonly error = signal('');
  amount = 0;
  amountUsd = 0;
  private finish?: (paid: boolean) => void;
  private commit?: () => Promise<void>;

  open(amount: number, commit: () => Promise<void>): Promise<boolean> {
    if (this.finish) return Promise.reject(new Error('A payment is already open.'));
    const usd = Math.round(amount * shopConfig.paypalDemoUsdPerJod * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(usd) || usd <= 0) {
      return Promise.reject(new Error('Invalid payment amount.'));
    }
    this.amount = amount;
    this.amountUsd = usd;
    this.commit = commit;
    this.error.set('');
    this.receipt.set(null);
    this.entering.set(true);
    this.paymentMethod.set(this.simulation ? 'card' : 'paypal');
    this.active.set(true);
    this.dialog.nativeElement.showModal();
    return new Promise(resolve => { this.finish = resolve; });
  }

  readonly prepare = async (): Promise<number> => {
    if (!this.active() || this.receipt()) throw new Error('This payment cannot be submitted again.');
    return this.amountUsd;
  };

  async approved(receipt: PaypalReceipt): Promise<void> {
    this.receipt.set(receipt);
    await this.save();
  }

  async save(): Promise<void> {
    if (this.saving() || !this.receipt() || !this.commit) return;
    this.saving.set(true);
    this.error.set('');
    try {
      await this.commit();
      this.close(true);
    } catch (error) {
      this.error.set('Sandbox payment received. Retry saving without paying again. ' +
        (error instanceof Error ? error.message : 'Could not update the request.'));
    } finally {
      this.saving.set(false);
    }
  }

  cancel(event?: Event): void {
    event?.preventDefault();
    if (!this.receipt() && !this.saving()) this.close(false);
  }

  private close(paid: boolean): void {
    this.dialog.nativeElement.close();
    this.active.set(false);
    const resolve = this.finish;
    this.finish = undefined;
    this.commit = undefined;
    resolve?.(paid);
  }

  ngOnDestroy(): void { this.finish?.(false); }
}
