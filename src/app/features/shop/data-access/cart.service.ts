import { computed, inject, Injectable, signal } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { CartItem, sameCartItem } from '@core/models/order.model';
import { firstValueFrom } from 'rxjs';
import { RentalService } from '../../rentals/data-access/rental.service';
import { calculateRentalQuote, RentalPeriod, StockReservation } from '../../rentals/data-access/rental-quote';

@Injectable({ providedIn: 'root' })
export class CartService {
  private auth = inject(AuthService);
  private rentals = inject(RentalService);
  readonly busy = signal(false);
  readonly items = computed<CartItem[]>(() =>
    (this.auth.profile()?.role === 'customer' ? this.auth.profile()?.cart || [] : [])
      .filter((item): item is CartItem => {
        const value = item as CartItem;
        return (
          !!value &&
          typeof value.productId === 'string' &&
          Number.isSafeInteger(value.quantity) &&
          value.quantity > 0
        );
      })
      .map((item) => ({
        ...item,
        offerType: (item.offerType === 'rent' || item.startDate || item.endDate ? 'rent' : 'sale') as 'rent' | 'sale',
        eventId: typeof item.eventId === 'string' && item.eventId ? item.eventId : null,
      })),
  );
  /** Cart lines the customer unticked; every other line, including newly added ones, is selected for checkout. */
  private readonly selections = signal(new Map<string, Set<string>>());
  private readonly unselected = computed(() => {
    const id = this.auth.profile()?.id || '';
    return this.selections().get(id) ?? this.loadUnselected(id);
  });
  private lineKey(item: CartItem): string {
    return [item.productId, item.eventId || '', item.offerType || 'sale', item.startDate || '', item.endDate || ''].join('|');
  }
  isSelected(item: CartItem): boolean {
    return !this.unselected().has(this.lineKey(item));
  }
  setSelected(items: CartItem[], selected: boolean): void {
    const id = this.auth.requireAccount(['customer']).id;
    const next = new Set(this.unselected());
    items.forEach((item) => (selected ? next.delete(this.lineKey(item)) : next.add(this.lineKey(item))));
    this.selections.update(accounts => new Map(accounts).set(id, next));
    try {
      sessionStorage.setItem('cart-unselected-' + id, JSON.stringify([...next]));
      // A different selection is a different checkout.
      localStorage.removeItem(this.key());
    } catch { /* The selection stays in memory. */ }
  }
  private loadUnselected(id: string): Set<string> {
    if (!id) return new Set();
    try {
      const saved: unknown = JSON.parse(sessionStorage.getItem('cart-unselected-' + id) || '[]');
      return new Set(Array.isArray(saved) ? saved.filter((key): key is string => typeof key === 'string') : []);
    } catch {
      return new Set();
    }
  }
  private key() {
    return `checkout-${this.auth.profile()?.id}`;
  }
  token(): string {
    let token = localStorage.getItem(this.key());
    if (!token) {
      token = crypto.randomUUID();
      localStorage.setItem(this.key(), token);
    }
    return token;
  }
  async save(items: CartItem[]): Promise<void> {
    if (this.busy()) throw new Error('Please wait for your cart to finish saving.');
    this.auth.requireAccount(['customer']);
    if (items.some((i) => !Number.isSafeInteger(i.quantity) || i.quantity < 1))
      throw new Error('Use positive whole quantities.');
    this.busy.set(true);
    try {
      await this.persist(items);
    } finally {
      this.busy.set(false);
    }
  }
  private async persist(items: CartItem[]): Promise<void> {
    await this.auth.updateProfile({ cart: items });
    // A failed checkout retains this token; a changed cart starts a new checkout.
    try { localStorage.removeItem(this.key()); } catch { /* The profile was saved. */ }
  }
  async add(productId: string, quantity: number, eventId: string | null): Promise<void> {
    const items = this.items().map((i) => ({ ...i }));
    const existing = items.find(
      (i) => i.offerType !== 'rent' && i.productId === productId && (i.eventId || null) === eventId,
    );
    if (existing) existing.quantity += quantity;
    else items.push({ productId, quantity, eventId, offerType: 'sale' });
    await this.save(items);
  }

  async addRental(productId: string, quantity: number, period: RentalPeriod, eventId: string | null): Promise<void> {
    await this.saveRental({ productId, quantity, eventId, ...period, offerType: 'rent' }, true);
  }

  /**
   * Adds several suggested rental offers (usually from different companies) in one save.
   * Every line is checked again for availability and price; nothing is added if one fails.
   * Each line stays a separate rental cart item, so each company gets its own request and contract.
   */
  async addRentals(
    offers: readonly { productId: string; quantity: number; expectedTotal: number }[],
    period: RentalPeriod,
    eventId: string | null,
  ): Promise<void> {
    if (this.busy()) throw new Error('Please wait for your cart to finish saving.');
    const actor = this.auth.requireAccount(['customer']);
    if (!offers.length) throw new Error('There are no suggested offers to add.');
    if (offers.some((offer) => !Number.isSafeInteger(offer.quantity) || offer.quantity < 1))
      throw new Error('Use positive whole quantities.');
    if (!period.startDate || !period.endDate || period.startDate < new Date().toLocaleDateString('en-CA'))
      throw new Error('Choose a current or future rental period.');
    this.busy.set(true);
    try {
      const [products, reservations] = await Promise.all([
        Promise.all(offers.map((offer) => firstValueFrom(this.rentals.loadProduct(offer.productId)))),
        firstValueFrom(this.rentals.loadReservations()),
      ]);
      if (this.auth.requireAccount(['customer']).id !== actor.id) throw new Error('The account changed. Please try again.');
      const items = this.items().map((item) => ({ ...item }));
      offers.forEach((offer, index) => {
        const product = products[index];
        if (!product) throw new Error('This item is not available for rental.');
        const selection: CartItem = { productId: product.id, quantity: offer.quantity, eventId, ...period, offerType: 'rent' };
        const existing = items.find((item) => sameCartItem(item, selection));
        const otherCartReservations: StockReservation[] = items
          .filter((item) => item.offerType === 'rent' && item.productId === product.id && !sameCartItem(item, selection) && item.startDate && item.endDate)
          .map((item) => ({ productId: product.id, companyId: product.companyId, startDate: item.startDate!, endDate: item.endDate!, quantity: item.quantity, kind: 'rental' }));
        const bookings = [...reservations, ...otherCartReservations];
        const quote = calculateRentalQuote(product, bookings, period, offer.quantity + (existing?.quantity || 0));
        if (!quote?.canRent) throw new Error('The requested rental dates or quantity are not available.');
        if (calculateRentalQuote(product, bookings, period, offer.quantity)?.total !== offer.expectedTotal)
          throw new Error('The price of a suggested offer changed. Review the updated offers and try again.');
        if (existing) { existing.quantity += offer.quantity; existing.id ||= crypto.randomUUID(); }
        else items.push({ ...selection, id: crypto.randomUUID() });
      });
      await this.persist(items);
    } finally { this.busy.set(false); }
  }

  async updateRental(target: CartItem, quantity: number): Promise<void> {
    await this.saveRental({ ...target, quantity }, false);
  }

  private async saveRental(selection: CartItem, merge: boolean): Promise<void> {
    if (this.busy()) throw new Error('Please wait for your cart to finish saving.');
    const actor = this.auth.requireAccount(['customer']);
    if (!Number.isSafeInteger(selection.quantity) || selection.quantity < 1)
      throw new Error('Use positive whole quantities.');
    if (!selection.startDate || !selection.endDate || selection.startDate < new Date().toLocaleDateString('en-CA'))
      throw new Error('Choose a current or future rental period.');
    this.busy.set(true);
    try {
      const [product, reservations] = await Promise.all([
        firstValueFrom(this.rentals.loadProduct(selection.productId)),
        firstValueFrom(this.rentals.loadReservations()),
      ]);
      if (this.auth.requireAccount(['customer']).id !== actor.id) throw new Error('The account changed. Please try again.');
      if (!product) throw new Error('This item is not available for rental.');
      const items = this.items().map((item) => ({ ...item }));
      const existing = items.find((item) => sameCartItem(item, selection));
      if (!merge && !existing) throw new Error('This rental is no longer in your cart.');
      const quantity = selection.quantity + (merge ? existing?.quantity || 0 : 0);
      const otherCartReservations: StockReservation[] = items
        .filter((item) => item.offerType === 'rent' && item.productId === product.id && !sameCartItem(item, selection) && item.startDate && item.endDate)
        .map((item) => ({ productId: product.id, companyId: product.companyId, startDate: item.startDate!, endDate: item.endDate!, quantity: item.quantity, kind: 'rental' }));
      const quote = calculateRentalQuote(product, [...reservations, ...otherCartReservations],
        { startDate: selection.startDate, endDate: selection.endDate }, quantity);
      if (!quote?.canRent) throw new Error('The requested rental dates or quantity are not available.');
      if (existing) { existing.quantity = quantity; existing.id ||= crypto.randomUUID(); }
      else items.push({ ...selection, offerType: 'rent', id: crypto.randomUUID() });
      await this.persist(items);
    } finally { this.busy.set(false); }
  }

  async remove(target: CartItem): Promise<void> {
    await this.save(this.items().filter((item) => !sameCartItem(item, target)));
  }
}
