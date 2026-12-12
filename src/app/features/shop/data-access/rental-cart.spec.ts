import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { accountSession } from '@core/auth/account-access.testing';
import { RentalService } from '../../rentals/data-access/rental.service';
import { CartService } from './cart.service';

describe('Rental items in the account cart', () => {
  let session: ReturnType<typeof accountSession>;
  let cart: CartService;
  let updateProfile: ReturnType<typeof vi.fn>;
  const period = { startDate: '2099-12-18', endDate: '2099-12-21' };
  beforeEach(() => {
    session = accountSession('customer', '25');
    session.user.update((u) => ({ ...u!, cart: [{ productId: 'sale', quantity: 2, eventId: null }] }));
    updateProfile = vi.fn(async (changes) => { session.user.update((u) => ({ ...u!, ...changes })); return session.user(); });
    Object.assign(session.auth, { updateProfile });
    TestBed.configureTestingModule({ providers: [
      { provide: AuthService, useValue: session.auth },
      { provide: RentalService, useValue: {
        loadProduct: () => of({ id: 'rent', companyId: '5', stock: 10, dailyRate: 2, depositPerItem: 3, deliveryFee: 5, minimumDays: 1 }),
        loadReservations: () => of([]),
      } },
    ] });
    cart = TestBed.inject(CartService);
  });

  it('saves dates and quantity in users.cart, merges the same period, and keeps sale items', async () => {
    await cart.addRental('rent', 3, period, null);
    const rentalId = cart.items().find((item) => item.offerType === 'rent')!.id;
    await cart.addRental('rent', 2, period, null);
    expect(cart.items()).toEqual([
      expect.objectContaining({ productId: 'sale', quantity: 2 }),
      expect.objectContaining({ id: rentalId, productId: 'rent', quantity: 5, offerType: 'rent', ...period }),
    ]);
    expect(updateProfile.mock.calls[1][0].cart).toHaveLength(2);
  });
  it('keeps cart checkout selections separate for each signed-in account', () => {
    try {
      const item = cart.items()[0];
      cart.setSelected([item], false);
      expect(cart.isSelected(item)).toBe(false);
      session.user.update(user => ({ ...user!, id: '26' }));
      expect(cart.isSelected(item)).toBe(true);
      session.user.update(user => ({ ...user!, id: '25' }));
      expect(cart.isSelected(item)).toBe(false);
    } finally {
      sessionStorage.removeItem('cart-unselected-25');
      sessionStorage.removeItem('cart-unselected-26');
    }
  });

  it('keeps separate periods and removes only the selected rental', async () => {
    await cart.addRental('rent', 3, period, null);
    const first = cart.items()[1];
    await cart.addRental('rent', 3, { startDate: '2099-12-22', endDate: '2099-12-25' }, null);
    await cart.remove(first);
    expect(cart.items()).toHaveLength(2);
    expect(cart.items()[1].startDate).toBe('2099-12-22');
  });

  it('checks overlapping quantities in the cart as well as live availability', async () => {
    await cart.addRental('rent', 6, period, null);
    await expect(cart.addRental('rent', 5, { startDate: '2099-12-19', endDate: '2099-12-22' }, null)).rejects.toThrow('not available');
    expect(cart.items()).toHaveLength(2);
  });

  it('updates whole quantities without adding them to the previous quantity', async () => {
    await cart.addRental('rent', 3, period, null);
    await cart.updateRental(cart.items()[1], 2);
    expect(cart.items()[1].quantity).toBe(2);
    await expect(cart.updateRental(cart.items()[1], 0.75)).rejects.toThrow('whole');
    expect(cart.items()[1].quantity).toBe(2);
  });

  it('keeps the cart on a failed save and blocks supplier access', async () => {
    updateProfile.mockRejectedValueOnce(new Error('Offline'));
    await expect(cart.addRental('rent', 3, period, null)).rejects.toThrow('Offline');
    expect(cart.items()).toHaveLength(1);
    expect(cart.busy()).toBe(false);
    session.user.update((u) => ({ ...u!, role: 'serviceProvider' }));
    expect(cart.items()).toEqual([]);
    await expect(cart.addRental('rent', 3, period, null)).rejects.toThrow('role');
  });
});
