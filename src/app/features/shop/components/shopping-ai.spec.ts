import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { ProductService } from '../../marketplace/data-access/product.service';
import { Product } from '../../marketplace/data-access/marketplace.models';
import { CartService } from '../data-access/cart.service';
import { ShoppingAiService } from '../data-access/shopping-ai.service';
import { ShoppingAi } from './shopping-ai';
const chair = {
  id: 'chair',
  companyId: 'c1',
  name: 'Chair',
  status: 'active',
  offerType: 'sale',
  stockVerified: true,
  quantity: 5,
  salePrice: 10,
  deliveryFee: 0,
} as Product;
describe('Shopping AI user confirmation and live stock', () => {
  let component: ShoppingAi, owner: string;
  const suggest = vi.fn(),
    analyze = vi.fn(),
    add = vi.fn(),
    getProducts = vi.fn();
  const cartItems = signal<{ productId: string; quantity: number; eventId: null }[]>([]);
  beforeEach(() => {
    owner = 'u1';
    vi.resetAllMocks();
    cartItems.set([]);
    getProducts.mockReturnValue(of([chair]));
    suggest.mockResolvedValue({
      summary: 'chairs',
      picks: [{ productId: 'chair', quantity: 2, reason: 'suitable' }],
      warnings: [],
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { requireAccount: () => ({ id: owner }) } },
        { provide: ProductService, useValue: { getProducts } },
        { provide: CartService, useValue: { items: cartItems, add } },
        { provide: ShoppingAiService, useValue: { suggest, analyze } },
      ],
    });
    component = TestBed.runInInjectionContext(() => new ShoppingAi());
    component.request = 'chairs';
    component.consent = true;
  });
  it('does not call NVIDIA without consent and never auto-adds a recommendation', async () => {
    component.consent = false;
    await component.run();
    expect(suggest).not.toHaveBeenCalled();
    component.consent = true;
    await component.run();
    expect(component.plan()?.picks).toHaveLength(1);
    expect(add).not.toHaveBeenCalled();
    await component.add('chair', 2);
    expect(add).toHaveBeenCalledWith('chair', 2, null);
    await component.add('chair', 2);
    expect(add).toHaveBeenCalledTimes(1);
  });
  it('blocks stale prices, exhausted stock and account changes before cart writes', async () => {
    await component.run();
    getProducts.mockReturnValue(of([{ ...chair, salePrice: 20 }]));
    await component.add('chair', 2);
    expect(add).not.toHaveBeenCalled();
    getProducts.mockReturnValue(of([chair]));
    cartItems.set([{ productId: 'chair', quantity: 4, eventId: null }]);
    await component.add('chair', 2);
    expect(add).not.toHaveBeenCalled();
    cartItems.set([]);
    owner = 'u2';
    await component.add('chair', 2);
    expect(add).not.toHaveBeenCalled();
    expect(component.error()).toContain('تغيّر الحساب');
  });
  it('clears analysis on request changes and ignores a stale result', async () => {
    component.mode = 'analysis';
    component.contract = 'terms';
    let resolve!: (value: unknown) => void;
    analyze.mockReturnValue(new Promise((r) => (resolve = r)));
    const pending = component.run();
    component.ngOnChanges();
    resolve({ summary: 'old request', risks: [], missing: [], questions: [], ranking: [] });
    await pending;
    expect(component.analysis()).toBeNull();
  });
});
