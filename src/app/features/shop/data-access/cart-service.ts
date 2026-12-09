import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';
import { CartItem, CartLine } from './shop-models';
import { shopConfig } from './shop-config';
import { ShopSession } from './shop-session';

@Injectable({ providedIn: 'root' })
export class CartService {
  constructor(
    private readonly http: HttpClient,
    private readonly session: ShopSession,
  ) {}

  async getLines(): Promise<CartLine[]> {
    const [user, products] = await Promise.all([
      this.session.getUser(),
      this.session.getProducts(),
    ]);
    return user.cart.map((item) => ({
      item,
      product: products.find((product) => product.id === item.productId) || null,
    }));
  }

  async saveCart(cart: CartItem[]): Promise<void> {
    const user = await this.session.getUser();
    await firstValueFrom(
      this.http.put(`${shopConfig.usersUrl}/${user.id}`, { cart }).pipe(timeout(15000)),
    );
  }

  async addProduct(productId: string, quantity: number): Promise<void> {
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new Error('أدخل كمية صحيحة أكبر من صفر.');
    }
    const [user, products] = await Promise.all([
      this.session.getUser(),
      this.session.getProducts(),
    ]);
    const product = products.find((product) => product.id === productId);
    if (!product) {
      throw new Error('المنتج غير متاح للبيع.');
    }
    const cart = user.cart.map((item) => ({ ...item }));
    const existing = cart.find(
      (item) => item.productId === productId && item.offerType === 'sale' && !item.eventId,
    );
    let totalQuantity = quantity;
    for (const item of cart) {
      if (item.productId === productId && item.offerType === 'sale') {
        totalQuantity += item.quantity;
      }
    }
    if (totalQuantity > product.totalQuantity - product.soldQuantity) {
      throw new Error('الكمية المطلوبة أكبر من المخزون المتاح.');
    }
    if (existing) {
      existing.quantity += quantity;
    } else {
      cart.push({ productId, quantity, offerType: 'sale', eventId: null });
    }
    await this.saveCart(cart);
  }

  async updateQuantity(target: CartItem, quantity: number): Promise<void> {
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new Error('أدخل كمية صحيحة أكبر من صفر.');
    }
    const lines = await this.getLines();
    const index = lines.findIndex((line) => this.sameItem(line.item, target));
    const line = lines[index];
    if (!line || !line.product) {
      throw new Error('عنصر السلة غير متاح.');
    }
    if (line.item.offerType !== 'sale') {
      throw new Error('تعديل التأجير يتم بالتنسيق مع قسم التأجير.');
    }
    const otherQuantity = lines.reduce((sum, item, itemIndex) => {
      if (
        itemIndex !== index &&
        item.item.offerType === 'sale' &&
        item.item.productId === line.item.productId
      ) {
        return sum + item.item.quantity;
      }
      return sum;
    }, 0);
    if (quantity + otherQuantity > line.product.totalQuantity - line.product.soldQuantity) {
      throw new Error('الكمية المطلوبة أكبر من المخزون المتاح.');
    }
    lines[index].item.quantity = quantity;
    await this.saveCart(lines.map((line) => line.item));
  }

  private sameItem(first: CartItem, second: CartItem): boolean {
    return (
      first.productId === second.productId &&
      first.offerType === second.offerType &&
      (first.eventId || null) === (second.eventId || null) &&
      first.startDate === second.startDate &&
      first.endDate === second.endDate
    );
  }

  async removeItem(target: CartItem): Promise<void> {
    const user = await this.session.getUser();
    await this.saveCart(user.cart.filter((item) => !this.sameItem(item, target)));
  }
}
