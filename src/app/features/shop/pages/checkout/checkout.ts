import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { CartLine } from '../../data-access/shop-models';
import { OrderDeliveryAddress } from '../../data-access/order';
import { CartService } from '../../data-access/cart-service';
import { CheckoutService } from '../../data-access/checkout-service';
import { ShopSession } from '../../data-access/shop-session';

@Component({
  selector: 'app-checkout',
  standalone: false,
  templateUrl: './checkout.html',
  styleUrl: './checkout.scss',
})
export class Checkout implements OnInit {
  lines: CartLine[] = [];
  addresses: OrderDeliveryAddress[] = [];
  address: OrderDeliveryAddress = { city: '', street: '' };
  customerName: string = '';
  isLoading: boolean = true;
  isBusy: boolean = false;
  errorMessage: string = '';

  constructor(
    private readonly cartService: CartService,
    private readonly session: ShopSession,
    private readonly checkoutService: CheckoutService,
    private readonly router: Router,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    try {
      const [lines, user] = await Promise.all([
        this.cartService.getLines(),
        this.session.getUser(),
      ]);
      this.lines = lines.filter((line) => line.item.offerType === 'sale');
      this.customerName = user.fullName;
      this.addresses = Array.isArray(user.addresses) ? user.addresses : [];
      if (this.addresses[0]) {
        this.address = { ...this.addresses[0] };
      }
    } catch (error) {
      this.errorMessage = error instanceof Error ? error.message : 'تعذر تحميل الطلب.';
    } finally {
      this.isLoading = false;
      this.changeDetector.markForCheck();
    }
  }

  get subtotal(): number {
    return this.lines.reduce(
      (sum, line) => sum + (line.product?.salePrice || 0) * line.item.quantity,
      0,
    );
  }

  get deliveryFee(): number {
    const fees: Record<string, number> = {};
    for (const line of this.lines) {
      if (line.product) {
        fees[line.product.companyId] = Math.max(
          fees[line.product.companyId] || 0,
          line.product.deliveryFee,
        );
      }
    }
    return Object.values(fees).reduce((sum, fee) => sum + fee, 0);
  }

  async submit(): Promise<void> {
    if (this.isBusy) {
      return;
    }
    this.isBusy = true;
    this.errorMessage = '';
    try {
      await this.checkoutService.prepare(this.address);
      await this.router.navigate(['/shop/payment']);
    } catch (error) {
      this.errorMessage = error instanceof Error ? error.message : 'تعذر تجهيز الطلب.';
    } finally {
      this.isBusy = false;
      this.changeDetector.markForCheck();
    }
  }

  async cancelPending(): Promise<void> {
    this.isBusy = true;
    try {
      await this.checkoutService.cancelPending();
      this.errorMessage = '';
    } catch (error) {
      this.errorMessage = error instanceof Error ? error.message : 'تعذر إلغاء الطلب.';
    } finally {
      this.isBusy = false;
      this.changeDetector.markForCheck();
    }
  }
}
