import { UserRole } from '../models/user.model';
import { RfqsApiService } from './rfqs-api.service';
import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, catchError, of, throwError } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { CompaniesApiService } from './companies-api.service';
import {
  CartItem,
  nextOrderStatuses,
  SalesOrder,
  OrderStatus,
  orderUnits,
} from '../models/order.model';
import { environment } from '../../../environments/environment';
import {
  Product,
  normalizeProductQuantities,
} from '../../features/marketplace/data-access/marketplace.models';

@Injectable({ providedIn: 'root' })
export class OrdersApiService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private companies = inject(CompaniesApiService);
  private quotes = inject(RfqsApiService);
  private url = environment.apiUrls.orders;

  private list() {
    return this.http.get<SalesOrder[]>(this.url);
  }
  async mine(seller = false): Promise<SalesOrder[]> {
    const user = await this.user(seller ? ['equipmentOwner'] : ['customer']);
    const company = seller ? await firstValueFrom(this.companies.getByOwner(user.id)) : null;
    if (seller && (!company || company.status !== 'approved'))
      throw new Error('An approved company is required.');
    return (
      await firstValueFrom(
        this.http
          .get<SalesOrder[]>(this.url, {
            params: seller ? { companyId: company!.id } : { userId: user.id },
          })
          .pipe(
            catchError((error: HttpErrorResponse) =>
              error.status === 404 ? of([]) : throwError(() => error),
            ),
          ),
      )
    )
      .filter((o) => (seller ? o.companyId === company!.id : o.userId === user.id))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }
  private async user(roles: UserRole[] = ['customer']) {
    await this.auth.ready;
    return this.auth.requireAccount(roles);
  }
  private async catalog(id: string): Promise<Product> {
    const raw = await firstValueFrom(
      this.http.get<Product>(`${environment.apiUrls.products}/${encodeURIComponent(id)}`),
    );
    // MockAPI prices may be JSON numbers or nonempty numeric strings.
    const price: unknown = raw.salePrice;
    const product = normalizeProductQuantities({
      ...raw,
      salePrice:
        typeof price === 'number' || (typeof price === 'string' && price.trim())
          ? Number(price)
          : NaN,
    });
    const company = product.companyId
      ? await firstValueFrom(this.companies.getById(product.companyId))
      : null;
    if (
      !company ||
      company.status !== 'approved' ||
      product.status !== 'active' ||
      product.offerType !== 'sale' ||
      !product.name?.trim() ||
      !Number.isFinite(product.salePrice) ||
      product.salePrice <= 0
    )
      throw new Error('This product is unavailable for purchase.');
    return product;
  }
  async checkout(
    cart: CartItem[],
    address: SalesOrder['deliveryAddress'],
    groupId: string,
    expectedTotal?: number,
  ): Promise<SalesOrder[]> {
    const user = await this.user();
    if (
      !cart.length ||
      !groupId ||
      !address.city.trim() ||
      !address.street.trim() ||
      !address.phone.trim() ||
      !address.contactName.trim()
    )
      throw new Error('Complete your cart and delivery details.');
    if (cart.some((i) => !i.productId || !Number.isSafeInteger(i.quantity) || i.quantity < 1))
      throw new Error('Quantities must be positive whole numbers.');
    for (const eventId of new Set(cart.map((i) => i.eventId).filter(Boolean))) {
      const event = await firstValueFrom(
        this.http.get<{ userId: string }>(
          `${environment.api.eventPlanning}/events/${encodeURIComponent(eventId!)}`,
        ),
      );
      if (event.userId !== user.id) throw new Error('Select an event belonging to your account.');
    }
    const products = await Promise.all(cart.map((i) => this.catalog(i.productId)));
    const fees = new Map<string, number>();
    products.forEach((p, index) => {
      const key = `${p.companyId}:${cart[index].eventId}`;
      fees.set(key, Math.max(fees.get(key) || 0, Number(p.deliveryFee) || 0));
    });
    const currentTotal =
      products.reduce((sum, p, index) => sum + p.salePrice * cart[index].quantity, 0) +
      [...fees.values()].reduce((sum, fee) => sum + fee, 0);
    if (expectedTotal !== undefined && Math.abs(currentTotal - expectedTotal) > 0.001)
      throw new Error('A price changed. Refresh your cart before checkout.');
    // Separate orders retain the supplier and event relationship. Retry uses the same group ID.
    const groups = new Map<string, number[]>();
    cart.forEach((item, index) => {
      const key = `${products[index].companyId}:${item.eventId || ''}`;
      groups.set(key, [...(groups.get(key) || []), index]);
    });
    const saved: SalesOrder[] = [];
    for (const indexes of groups.values()) {
      const first = indexes[0];
      const current = await firstValueFrom(this.list());
      const existing = current.find(
        (o) =>
          o.userId === user.id &&
          o.checkoutGroupId === groupId &&
          o.companyId === products[first].companyId &&
          o.eventId === cart[first].eventId,
      );
      if (existing) {
        saved.push(existing);
        continue;
      }
      const items = [];
      for (const index of indexes) {
        const item = cart[index];
        const latest = await this.catalog(item.productId);
        if (
          latest.salePrice !== products[index].salePrice ||
          Number(latest.deliveryFee || 0) !== Number(products[index].deliveryFee || 0)
        )
          throw new Error('A price changed. Refresh your cart before checkout.');
        const requested = indexes
          .filter((n) => cart[n].productId === item.productId)
          .reduce((sum, n) => sum + cart[n].quantity, 0);
        if (requested > latest.quantity - orderUnits(current, item.productId))
          throw new Error(`Insufficient stock for ${latest.name}. Refresh your cart.`);
        items.push({
          ...item,
          productName: latest.name,
          unitPrice: latest.salePrice,
          total: Math.round(latest.salePrice * item.quantity * 100) / 100,
        });
      }
      const subtotal = items.reduce((sum, i) => sum + i.total, 0);
      const deliveryFee = Math.max(0, ...indexes.map((i) => Number(products[i].deliveryFee) || 0));
      const now = new Date().toISOString();
      const draft: Omit<SalesOrder, 'id'> = {
        orderNumber: `ORD-${crypto.randomUUID()}`,
        checkoutGroupId: groupId,
        userId: user.id,
        companyId: products[first].companyId!,
        eventId: cart[first].eventId,
        items,
        subtotal,
        deliveryFee,
        discount: 0,
        totalPrice: Math.round((subtotal + deliveryFee) * 100) / 100,
        createdAt: now,
        deliveryAddress: address,
        inventoryPolicy: 'reserved-v1',
        orderStatus: 'pending',
        payment: { method: 'mock', status: 'pending', isMock: true },
        statusHistory: [{ status: 'pending', at: now, by: user.id }],
      };
      saved.push(await firstValueFrom(this.http.post<SalesOrder>(this.url, draft)));
    }
    return saved;
  }
  async acceptQuote(
    id: string,
    address: SalesOrder['deliveryAddress'],
    expectedTotal?: number,
  ): Promise<SalesOrder> {
    const user = await this.user();
    if (
      !address.contactName.trim() ||
      !address.city.trim() ||
      !address.street.trim() ||
      !address.phone.trim()
    )
      throw new Error('Complete your delivery details.');
    const rfq = (await this.quotes.mine(false)).find((r) => r.id === id);
    if (!rfq?.quote) throw new Error('This quote is unavailable.');
    const orders = await firstValueFrom(this.list());
    const existing = orders.find((o) => o.rfqId === id && o.userId === user.id);
    if (existing) {
      await this.quotes.accepted(id);
      return existing;
    }
    if (rfq.status !== 'quoted' || rfq.quote.expiresOn < new Date().toLocaleDateString('en-CA'))
      throw new Error('This quote has expired or is unavailable.');
    if (
      !Number.isFinite(rfq.quote.unitPrice) ||
      rfq.quote.unitPrice <= 0 ||
      !Number.isFinite(rfq.quote.deliveryFee) ||
      rfq.quote.deliveryFee < 0
    )
      throw new Error('The quoted price is invalid.');
    const quoteTotal = rfq.quote.unitPrice * rfq.quantity + rfq.quote.deliveryFee;
    if (expectedTotal !== undefined && Math.abs(quoteTotal - expectedTotal) > 0.001)
      throw new Error('The quote changed. Refresh and review the new price before accepting.');
    if (rfq.eventId) {
      const event = await firstValueFrom(
        this.http.get<{ userId: string }>(
          `${environment.api.eventPlanning}/events/${encodeURIComponent(rfq.eventId)}`,
        ),
      );
      if (event.userId !== user.id) throw new Error('Select your own event.');
    }
    const product = await this.catalog(rfq.productId);
    if (
      !Number.isSafeInteger(rfq.quantity) ||
      rfq.quantity < 1 ||
      rfq.quantity > product.quantity - orderUnits(orders, rfq.productId)
    )
      throw new Error('The quoted quantity is no longer available.');
    const subtotal = Math.round(rfq.quote.unitPrice * rfq.quantity * 1000) / 1000;
    const now = new Date().toISOString();
    const saved = await firstValueFrom(
      this.http.post<SalesOrder>(this.url, {
        orderNumber: `ORD-${crypto.randomUUID()}`,
        checkoutGroupId: `rfq-${id}`,
        rfqId: id,
        userId: user.id,
        companyId: rfq.companyId,
        eventId: rfq.eventId,
        items: [
          {
            productId: rfq.productId,
            productName: product.name,
            quantity: rfq.quantity,
            eventId: rfq.eventId,
            unitPrice: rfq.quote.unitPrice,
            total: subtotal,
          },
        ],
        subtotal,
        deliveryFee: rfq.quote.deliveryFee,
        discount: 0,
        totalPrice: Math.round((subtotal + rfq.quote.deliveryFee) * 1000) / 1000,
        createdAt: now,
        deliveryAddress: address,
        inventoryPolicy: 'reserved-v1',
        orderStatus: 'pending',
        payment: { method: 'mock', status: 'pending', isMock: true },
        statusHistory: [{ status: 'pending', at: now, by: user.id }],
      }),
    );
    await this.quotes.accepted(id);
    return saved;
  }

  async change(id: string, status: OrderStatus, seller: boolean): Promise<SalesOrder> {
    const user = await this.user(seller ? ['equipmentOwner'] : ['customer']);
    const order = (await this.mine(seller)).find((o) => o.id === id);
    if (!order || !nextOrderStatuses(order, seller).includes(status))
      throw new Error('This order transition is not allowed.');
    if (status === 'confirmed') {
      const orders = await firstValueFrom(this.list());
      for (const item of order.items) {
        const product = await this.catalog(item.productId);
        if (item.quantity > product.quantity - orderUnits(orders, item.productId, id))
          throw new Error('Not enough stock to confirm this order.');
      }
    }
    const payment =
      ['cancelled', 'rejected'].includes(status) && order.payment.status === 'paid'
        ? { ...order.payment, status: 'refunded' as const }
        : order.payment;
    if (status === 'shipped' && payment.status !== 'paid')
      throw new Error('Payment must be completed before shipping.');
    return firstValueFrom(
      this.http.put<SalesOrder>(`${this.url}/${id}`, {
        ...order,
        orderStatus: status,
        payment,
        statusHistory: [
          ...(order.statusHistory || []),
          { status, at: new Date().toISOString(), by: user.id },
        ],
      }),
    );
  }
  async pay(id: string): Promise<SalesOrder> {
    const order = (await this.mine()).find((o) => o.id === id);
    if (!order || !['pending', 'confirmed'].includes(order.orderStatus))
      throw new Error('This order cannot be paid.');
    if (order.payment.status === 'paid') return order;
    return firstValueFrom(
      this.http.put<SalesOrder>(`${this.url}/${id}`, {
        ...order,
        payment: { method: 'mock', status: 'paid', isMock: true },
        statusHistory: [
          ...(order.statusHistory || []),
          { status: 'payment-paid', at: new Date().toISOString(), by: order.userId },
        ],
      }),
    );
  }
}
