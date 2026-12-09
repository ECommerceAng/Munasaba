import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpClient } from '@angular/common/http';
import { of } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { ShopSession } from './shop-session';
import { ShopUser } from './shop-models';

describe('Firebase to MockAPI profile matching', () => {
  let session: ShopSession;
  let users: ShopUser[];
  const http = { get: vi.fn() };
  const auth = { ready: Promise.resolve(), firebaseUser: vi.fn() };

  beforeEach(() => {
    vi.resetAllMocks();
    auth.firebaseUser.mockReturnValue({ uid: 'firebase-customer' });
    users = [
      {
        id: '6',
        firebaseUid: 'firebase-customer',
        fullName: 'Customer',
        role: 'customer',
        status: 'active',
        cart: [],
        addresses: [],
      },
    ];
    http.get.mockImplementation(() => of(users));
    session = new ShopSession(http as unknown as HttpClient, auth as unknown as AuthService);

  });

  it('uses the exact firebaseUid and returns users.id for business data', async () => {
    users.unshift({ ...users[0], id: '9', firebaseUid: 'firebase-customer-other' });
    const user = await session.getUser();
    expect(user.id).toBe('6');
    expect(http.get).toHaveBeenCalledWith(expect.any(String), {
      params: { firebaseUid: 'firebase-customer' },
    });
  });

  it('resolves a separate cart when the signed-in account changes', async () => {
    users[0].cart = [{ productId: 'product-a', quantity: 1, offerType: 'sale' }];
    users.push({ ...users[0], id: '7', firebaseUid: 'firebase-other',
      cart: [{ productId: 'product-b', quantity: 2, offerType: 'sale' }] });
    expect(session.previewMode).toBe(false);
    expect((await session.getUser()).cart[0].productId).toBe('product-a');
    auth.firebaseUser.mockReturnValue({ uid: 'firebase-other' });
    const other = await session.getUser();
    expect(other.id).toBe('7');
    expect(other.cart[0].productId).toBe('product-b');
  });
  it('requires a signed-in Firebase user', async () => {
    auth.firebaseUser.mockReturnValue(null);
    await expect(session.getUser()).rejects.toThrow('سجّل الدخول');
    expect(http.get).not.toHaveBeenCalled();
  });

  it('rejects ambiguous, missing and suspended profiles', async () => {
    users.push({ ...users[0], id: '7' });
    await expect(session.getUser()).rejects.toThrow();
    users.splice(1, 1);
    users[0].status = 'suspended';
    await expect(session.getUser()).rejects.toThrow();
    users = [];
    await expect(session.getUser()).rejects.toThrow();
  });

  it('rejects customer access to supplier actions', async () => {
    vi.spyOn(session, 'getCompanies').mockResolvedValue([
      { id: '1', ownerId: '6', name: 'Demo', status: 'approved', businessType: 'equipmentOwner' },
    ]);
    await expect(session.getSellerCompany()).rejects.toThrow('حساب الشركة');
  });

  it('resolves an approved company through ownerId', async () => {
    users[0].role = 'equipmentOwner';
    vi.spyOn(session, 'getCompanies').mockResolvedValue([
      { id: '1', ownerId: '6', name: 'Demo', status: 'approved', businessType: 'equipmentOwner' },
    ]);
    expect((await session.getSellerCompany()).id).toBe('1');
  });
});
