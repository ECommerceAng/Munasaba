import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';
import { Order, OrderDeliveryAddress } from './order';
import { CartItem, ShopProduct } from './shop-models';
import { ShopSession } from './shop-session';
import { CartService } from './cart-service';
import { OrdersService } from './orders-service';
import { shopConfig } from './shop-config';

export function money(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

@Injectable({ providedIn: 'root' })
export class CheckoutService {
  private isBusy: boolean = false;
  private readonly storageKey = 'munasaba.checkoutGroupId';

  constructor(
    private readonly http: HttpClient,
    private readonly session: ShopSession,
    private readonly cartService: CartService,
    private readonly ordersService: OrdersService,
  ) {}

  get groupId(): string {
    return sessionStorage.getItem(this.storageKey) || '';
  }

  async getGroupOrders(groupId: string = this.groupId): Promise<Order[]> {
    if (!groupId) {
      return [];
    }
    const user = await this.session.getUser();
    const orders = await firstValueFrom(this.ordersService.getCheckoutOrders(groupId));
    return orders.filter((order) => order.userId === user.id && order.orderStatus !== 'cancelled');
  }

  async prepare(address: OrderDeliveryAddress): Promise<Order[]> {
    if (this.isBusy) {
      throw new Error('يجري تجهيز الطلب، انتظر قليلًا.');
    }
    if (!address.city.trim() || !address.street.trim()) {
      throw new Error('أدخل المدينة وعنوان التسليم.');
    }
    this.isBusy = true;
    try {
      const [user, products] = await Promise.all([
        this.session.getUser(),
        this.session.getProducts(),
      ]);
      const cart = user.cart.filter((item) => item.offerType === 'sale');
      if (cart.length === 0) {
        throw new Error('أضف منتجات للبيع إلى السلة أولًا.');
      }
      this.validateCart(cart, products);
      let existing = await this.getGroupOrders();
      if (existing.length > 0 && existing.every((order) => order.payment.status === 'paid')) {
        sessionStorage.removeItem(this.storageKey);
        existing = [];
      }
      if (!this.groupId) {
        sessionStorage.setItem(this.storageKey, crypto.randomUUID());
      }
      const companyIds = [
        ...new Set(
          cart.map((item) => products.find((product) => product.id === item.productId)!.companyId),
        ),
      ];
      if (existing.some((order) => !companyIds.includes(order.companyId))) {
        throw new Error('تغيّرت شركات السلة. ألغِ الطلب غير المكتمل وأعد التجهيز.');
      }
      const result: Order[] = [];
      for (const companyId of companyIds) {
        const companyItems = cart.filter(
          (item) =>
            products.find((product) => product.id === item.productId)!.companyId === companyId,
        );
        const productIds = [...new Set(companyItems.map((item) => item.productId))];
        const items = productIds.map((productId) => {
          const product = products.find((product) => product.id === productId)!;
          const quantity = companyItems
            .filter((item) => item.productId === productId)
            .reduce((sum, item) => sum + item.quantity, 0);
          return {
            productId: product.id,
            productName: product.name,
            quantity,
            unitPrice: product.salePrice,
            total: money(quantity * product.salePrice),
          };
        });
        const previous = existing.find((order) => order.companyId === companyId);
        if (previous) {
          if (JSON.stringify(previous.items) !== JSON.stringify(items)) {
            throw new Error('تغيّرت السلة أو الأسعار. ألغِ الطلب غير المكتمل ثم أعد التجهيز.');
          }
          if (previous.payment.status === 'paid') {
            throw new Error('توجد دفعة محفوظة ضمن هذا الطلب. أكمل حفظ الدفع أولًا.');
          }
          result.push(
            await firstValueFrom(
              this.ordersService.updateOrder(previous.id, {
                deliveryAddress: { city: address.city.trim(), street: address.street.trim() },
              }),
            ),
          );
          continue;
        }
        const subtotal = money(items.reduce((sum, item) => sum + item.total, 0));
        // رسوم توصيل واحدة للشركة، بأعلى رسم ضمن منتجاتها في هذه النسخة التجريبية.
        const deliveryFee = Math.max(
          ...companyItems.map(
            (item) => products.find((product) => product.id === item.productId)!.deliveryFee,
          ),
        );
        const eventIds = [...new Set(companyItems.map((item) => item.eventId || null))];
        const createdAt = new Date().toISOString();
        const order: Omit<Order, 'id'> = {
          orderNumber: 'ORD-' + crypto.randomUUID().slice(0, 8).toUpperCase(),
          checkoutGroupId: this.groupId,
          userId: user.id,
          companyId,
          eventId: eventIds.length === 1 ? eventIds[0] : null,
          rfqId: null,
          items,
          subtotal,
          deliveryFee,
          discount: 0,
          totalPrice: money(subtotal + deliveryFee),
          deliveryAddress: { city: address.city.trim(), street: address.street.trim() },
          payment: { method: shopConfig.simulatePayments ? 'simulation' : 'paypal', status: 'pending', isMock: true },
          orderStatus: 'pending',
          deliveryDate: null,
          statusHistory: [{ status: 'pending', at: createdAt }],
          createdAt,
        };
        result.push(await firstValueFrom(this.ordersService.createOrder(order)));
      }
      return result;
    } finally {
      this.isBusy = false;
    }
  }

  private validateCart(cart: CartItem[], products: ShopProduct[]): void {
    const quantities: Record<string, number> = {};
    for (const item of cart) {
      if (!Number.isInteger(item.quantity) || item.quantity < 1) {
        throw new Error('إحدى كميات السلة غير صالحة.');
      }
      quantities[item.productId] = (quantities[item.productId] || 0) + item.quantity;
    }
    for (const productId of Object.keys(quantities)) {
      const product = products.find((product) => product.id === productId);
      if (!product || quantities[productId] > product.totalQuantity - product.soldQuantity) {
        throw new Error('تغيّر توفر أحد المنتجات. ارجع إلى السلة لتحديثها.');
      }
      if (!Number.isFinite(Number(product.salePrice)) || Number(product.salePrice) <= 0) {
        throw new Error('سعر أحد المنتجات غير صالح. حدّث السلة قبل الدفع.');
      }
    }
  }

  async validatePayment(): Promise<Order[]> {
    const orders = await this.getGroupOrders();
    if (orders.length === 0) {
      throw new Error('لا يوجد طلب مجهّز للدفع.');
    }
    if (orders.some((order) => order.payment.status === 'paid')) {
      throw new Error('توجد عملية دفع محفوظة. استخدم إكمال تحديث الطلب بدل الدفع مجددًا.');
    }
    const products = await this.session.getProducts();
    const cart = orders.flatMap((order) =>
      order.items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        offerType: 'sale',
      })),
    );
    this.validateCart(cart, products);
    for (const order of orders) {
      for (const item of order.items) {
        const product = products.find((product) => product.id === item.productId)!;
        if (product.salePrice !== item.unitPrice) {
          throw new Error('تغيّر سعر أحد المنتجات. ألغِ الطلب وأعده بالسعر الحالي.');
        }
      }
    }
    return orders;
  }

  async savePayment(transactionId: string, amountUsd: number): Promise<void> {
    if (!transactionId.trim() || !Number.isFinite(amountUsd) || amountUsd <= 0) {
      throw new Error('نتيجة الدفع غير صالحة.');
    }
    const orders = await this.getGroupOrders();
    const products = await this.session.getProducts();
    for (const order of orders) {
      if (order.payment.status === 'paid') {
        if (order.payment.transactionId !== transactionId) {
          throw new Error('الطلب مرتبط بعملية دفع مختلفة.');
        }
        continue;
      }
      const stockUpdates = order.items.map((item) => {
        const product = products.find((product) => product.id === item.productId);
        if (!product) {
          throw new Error('الدفع تم، لكن بيانات المنتج غير متاحة. أعد إكمال التحديث.');
        }
        return {
          productId: item.productId,
          quantity: item.quantity,
          beforeSoldQuantity: product.soldQuantity,
          targetSoldQuantity: product.soldQuantity + item.quantity,
          applied: false,
        };
      });
      await firstValueFrom(
        this.ordersService.updateOrder(order.id, {
          payment: {
            method: transactionId.startsWith('SIM-') ? 'simulation' : 'paypal',
            status: 'paid',
            isMock: true,
            transactionId,
            amountUsd,
            stockUpdates,
          },
          orderStatus: 'confirmed',
          statusHistory: [
            ...order.statusHistory,
            { status: 'confirmed', at: new Date().toISOString() },
          ],
        }),
      );
    }
    await this.completeStockUpdates();
  }

  async completeStockUpdates(): Promise<void> {
    const orders = await this.getGroupOrders();
    if (orders.length === 0 || orders.some((order) => order.payment.status !== 'paid')) {
      throw new Error('لم يكتمل حفظ الدفع لكل الطلبات بعد.');
    }
    for (const order of orders) {
      const updates = order.payment.stockUpdates || [];
      for (const update of updates) {
        if (update.applied) {
          continue;
        }
        const product = await firstValueFrom(
          this.http
            .get<ShopProduct>(`${shopConfig.productsUrl}/${encodeURIComponent(update.productId)}`)
            .pipe(timeout(15000)),
        );
        const soldQuantity = Number(product.soldQuantity);
        if (
          !Number.isFinite(soldQuantity) ||
          !Number.isFinite(Number(product.totalQuantity)) ||
          update.targetSoldQuantity > Number(product.totalQuantity)
        ) {
          throw new Error(
            'الدفع محفوظ، لكن المخزون الحالي لا يغطي الطلب. راجع الشركة لإكمال المعالجة.',
          );
        }
        if (
          soldQuantity !== update.beforeSoldQuantity &&
          soldQuantity !== update.targetSoldQuantity
        ) {
          throw new Error(
            'تغيّر المخزون أثناء العملية. الدفع محفوظ وتحديث المخزون يحتاج مراجعة الشركة.',
          );
        }
        if (soldQuantity === update.beforeSoldQuantity) {
          await firstValueFrom(
            this.http
              .put(`${shopConfig.productsUrl}/${encodeURIComponent(update.productId)}`, {
                soldQuantity: update.targetSoldQuantity,
              })
              .pipe(timeout(15000)),
          );
        }
        update.applied = true;
        await firstValueFrom(
          this.ordersService.updateOrder(order.id, {
            payment: { ...order.payment, stockUpdates: updates },
          }),
        );
      }
    }
    const user = await this.session.getUser();
    const purchased = orders.flatMap((order) => order.items);
    const remaining = user.cart.filter((item) => {
      if (item.offerType !== 'sale') {
        return true;
      }
      const quantity = purchased
        .filter((product) => product.productId === item.productId)
        .reduce((sum, product) => sum + product.quantity, 0);
      const currentQuantity = user.cart
        .filter((line) => line.productId === item.productId && line.offerType === 'sale')
        .reduce((sum, line) => sum + line.quantity, 0);
      // نحافظ على أي تغييرات جديدة أضافها المستخدم أثناء الدفع.
      return currentQuantity !== quantity;
    });
    await this.cartService.saveCart(remaining);
  }

  async cancelPending(): Promise<void> {
    const orders = await this.getGroupOrders();
    if (orders.some((order) => order.payment.status === 'paid')) {
      throw new Error('توجد دفعة محفوظة، أكمل تحديث الطلب.');
    }
    for (const order of orders) {
      await firstValueFrom(
        this.ordersService.updateOrder(order.id, {
          orderStatus: 'cancelled',
          payment: { ...order.payment, status: 'cancelled' },
          statusHistory: [
            ...order.statusHistory,
            { status: 'cancelled', at: new Date().toISOString() },
          ],
        }),
      );
    }
    sessionStorage.removeItem(this.storageKey);
  }
}
