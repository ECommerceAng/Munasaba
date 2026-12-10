import { HttpErrorResponse } from '@angular/common/http';
import { Component, Input, OnChanges, OnDestroy, inject, signal } from '@angular/core';
import { SharedModule } from '@shared/shared-module';
import { AuthService } from '@core/auth/auth.service';
import { firstValueFrom } from 'rxjs';
import { ProductService } from '../../marketplace/data-access/product.service';
import { Product } from '../../marketplace/data-access/marketplace.models';
import { CartService } from '../data-access/cart.service';
import {
  ShoppingAiService,
  ShoppingPlan,
  QuoteCandidate,
  QuoteAnalysis,
  saleCatalog,
  shoppingTotal,
} from '../data-access/shopping-ai.service';

@Component({
  selector: 'app-shopping-ai',
  standalone: true,
  imports: [SharedModule],
  templateUrl: './shopping-ai.html',
  styleUrl: './shopping-ai.scss',
})
export class ShoppingAi implements OnChanges, OnDestroy {
  @Input() mode: 'shopping' | 'analysis' = 'shopping';
  @Input() offers: QuoteCandidate[] = [];
  private readonly service = inject(ShoppingAiService);
  private readonly productsApi = inject(ProductService);
  private readonly cart = inject(CartService);
  private readonly auth = inject(AuthService);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly plan = signal<ShoppingPlan | null>(null);
  readonly analysis = signal<QuoteAnalysis | null>(null);
  request = '';
  budget = 500;
  contract = '';
  consent = false;
  products: Product[] = [];
  private owner = '';
  private version = 0;
  private destroyed = false;
  readonly added = signal<string[]>([]);
  ngOnChanges(): void {
    this.version++;
    this.analysis.set(null);
    this.consent = false;
  }
  ngOnDestroy(): void {
    this.destroyed = true;
    this.version++;
  }
  product(id: string) {
    return this.products.find((p) => p.id === id);
  }
  total() {
    return this.plan() ? shoppingTotal(this.plan()!.picks, this.products) : 0;
  }
  offer(id: string) {
    return this.offers.find((o) => o.id === id);
  }
  async run(): Promise<void> {
    if (this.busy()) return;
    this.error.set('');
    this.notice.set('');
    this.plan.set(null);
    this.analysis.set(null);
    this.added.set([]);
    if (!this.consent) {
      this.error.set('وافق على إرسال النص المحدد إلى NVIDIA أولاً.');
      return;
    }
    const version = ++this.version;
    this.busy.set(true);
    try {
      this.owner = this.auth.requireAccount(
        this.mode === 'shopping' ? ['customer'] : ['customer', 'equipmentOwner', 'serviceProvider'],
      ).id;
      if (this.mode === 'shopping') {
        this.products = saleCatalog(await firstValueFrom(this.productsApi.getProducts()));
        const result = await this.service.suggest(this.request, this.budget, this.products);
        if (!this.destroyed && version === this.version) this.plan.set(result);
      } else {
        const result = await this.service.analyze(this.contract, this.offers);
        if (!this.destroyed && version === this.version) this.analysis.set(result);
      }
    } catch (error) {
      if (!this.destroyed && version === this.version)
        this.error.set(
          error instanceof HttpErrorResponse && [401, 403].includes(error.status)
            ? 'تعذر توثيق الاتصال بـ NVIDIA. اضبط NVIDIA_API_KEY في ملف .env ثم أعد تشغيل خادم المشروع.'
            : error instanceof HttpErrorResponse && error.status === 429
              ? 'وصلت طلبات NVIDIA للحد المؤقت. انتظر قليلاً ثم أعد المحاولة.'
              : error instanceof Error
                ? error.message
                : 'تعذر الاتصال بـ NVIDIA.',
        );
    } finally {
      this.busy.set(false);
    }
  }
  async add(id: string, quantity: number): Promise<void> {
    if (this.busy() || this.added().includes(id)) return;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      if (this.auth.requireAccount(['customer']).id !== this.owner)
        throw new Error('تغيّر الحساب. اطلب اقتراحاً جديداً.');
      const pick = this.plan()?.picks.find((p) => p.productId === id && p.quantity === quantity);
      if (!pick) throw new Error('اطلب اقتراحاً جديداً.');
      const current = saleCatalog(await firstValueFrom(this.productsApi.getProducts())).find(
        (p) => p.id === id,
      );
      const before = this.product(id);
      if (
        !current ||
        !before ||
        current.salePrice !== before.salePrice ||
        current.deliveryFee !== before.deliveryFee
      )
        throw new Error('تغيّر السعر أو التوفر. اطلب اقتراحاً جديداً.');
      const inCart = this.cart
        .items()
        .filter((p) => p.productId === id)
        .reduce((sum, p) => sum + p.quantity, 0);
      if (quantity + inCart > current.quantity)
        throw new Error('المخزون لا يغطي الكمية المقترحة مع الموجود في السلة.');
      if (this.auth.requireAccount(['customer']).id !== this.owner)
        throw new Error('تغيّر الحساب. أعد المحاولة.');
      await this.cart.add(id, quantity, null);
      this.added.update((items) => [...items, id]);
      this.notice.set('تمت إضافة الكمية إلى سلتك. راجع إجمالي السلة قبل الدفع.');
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'تعذر إضافة المنتج.');
    } finally {
      this.busy.set(false);
    }
  }
}
