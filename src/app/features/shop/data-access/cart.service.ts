import { computed, inject, Injectable, signal } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { CartItem } from '@core/models/order.model';

@Injectable({ providedIn: 'root' })
export class CartService {
  private auth = inject(AuthService);
  readonly busy = signal(false);
  readonly items = computed(() =>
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
        eventId: typeof item.eventId === 'string' && item.eventId ? item.eventId : null,
      })),
  );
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
      await this.auth.updateProfile({ cart: items });
      // A failed checkout retains this token; a changed cart starts a new checkout.
      try {
        localStorage.removeItem(this.key());
      } catch {
        /* The saved profile is still valid. */
      }
    } finally {
      this.busy.set(false);
    }
  }
  async add(productId: string, quantity: number, eventId: string | null): Promise<void> {
    const items = this.items().map((i) => ({ ...i }));
    const existing = items.find(
      (i) => i.productId === productId && (i.eventId || null) === eventId,
    );
    if (existing) existing.quantity += quantity;
    else items.push({ productId, quantity, eventId });
    await this.save(items);
  }
}
