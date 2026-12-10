import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { CartService } from '../../data-access/cart-service';
import { CartLine, ShopProduct } from '../../data-access/shop-models';
import { ShopSession } from '../../data-access/shop-session';
import { money } from '../../data-access/checkout-service';

@Component({
  selector: 'app-cart',
  standalone: false,
  templateUrl: './cart.html',
  styleUrl: './cart.scss',
})
export class Cart implements OnInit {
  lines: CartLine[] = [];
  products: ShopProduct[] = [];
  quantities: Record<string, number> = {};
  isLoading: boolean = true;
  isBusy: boolean = false;
  errorMessage: string = '';

  constructor(
    private readonly cartService: CartService,
    private readonly session: ShopSession,
    private readonly router: Router,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.isLoading = true;
    this.errorMessage = '';
    try {
      [this.lines, this.products] = await Promise.all([
        this.cartService.getLines(),
        this.session.getProducts(),
      ]);
    } catch (error) {
      this.errorMessage = error instanceof Error ? error.message : 'تعذر تحميل السلة.';
    } finally {
      this.isLoading = false;
      this.changeDetector.markForCheck();
    }
  }

  get saleCount(): number {
    return this.lines.filter((line) => line.item.offerType === 'sale').length;
  }
  get subtotal(): number {
    return money(
      this.lines.reduce((sum, line) => {
        if (line.item.offerType === 'sale' && line.product) {
          return sum + line.product.salePrice * line.item.quantity;
        }
        return sum;
      }, 0),
    );
  }

  async add(product: ShopProduct): Promise<void> {
    await this.run(() => this.cartService.addProduct(product.id, this.quantities[product.id] || 1));
  }

  async update(line: CartLine, quantity: number): Promise<void> {
    await this.run(() => this.cartService.updateQuantity(line.item, quantity));
  }

  async remove(line: CartLine): Promise<void> {
    await this.run(() => this.cartService.removeItem(line.item));
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this.isBusy) {
      return;
    }
    this.isBusy = true;
    this.errorMessage = '';
    try {
      await action();
      this.lines = await this.cartService.getLines();
    } catch (error) {
      this.errorMessage = error instanceof Error ? error.message : 'تعذر حفظ السلة.';
    } finally {
      this.isBusy = false;
      this.changeDetector.markForCheck();
    }
  }

  checkout(): void {
    void this.router.navigate(['/shop/checkout']);
  }
}
