import { computed, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { AppUser, UserRole, UserStatus } from '../models/user.model';

/** Local test session. Uses the actual policy without starting Firebase or sending HTTP. */
export function accountSession(
  role: UserRole = 'customer',
  id = '1',
  status: UserStatus = 'active',
) {
  const user = signal<AppUser | null>({
    id,
    role,
    status,
    firebaseUid: `uid-${id}`,
    fullName: `User ${id}`,
    email: 'test@example.test',
    phone: '',
    avatar: '',
    addresses: [],
    cart: [],
    wishlist: [],
    preferences: { language: 'en', currency: 'JOD' },
    createdAt: '2026-12-09',
    emailVerified: true,
  });
  const firebase = signal<{ uid: string; emailVerified: boolean } | null>({
    uid: `uid-${id}`,
    emailVerified: true,
  });
  const auth = Object.assign(Object.create(AuthService.prototype), {
    ready: Promise.resolve(),
    profile: user,
    firebaseUser: firebase,
    isLoggedIn: computed(() => firebase() !== null),
    emailVerified: computed(() => user()?.emailVerified === true),
    role: computed(() => user()?.role),
    isSupplier: computed(() => ['equipmentOwner', 'serviceProvider'].includes(user()?.role || '')),
    isAdmin: computed(() => user()?.role === 'admin'),
  }) as AuthService;
  Object.assign(auth, {
    accountActive: computed(() => {
      try {
        auth.requireAccount(['customer', 'equipmentOwner', 'serviceProvider', 'admin']);
        return true;
      } catch {
        return false;
      }
    }),
    canUseCustomerFeatures: computed(() => auth.accountActive() && user()?.role === 'customer'),
    canManageEquipment: computed(() => auth.accountActive() && user()?.role === 'equipmentOwner'),
    canManageServices: computed(() => auth.accountActive() && user()?.role === 'serviceProvider'),
  });
  return { auth, user, firebase };
}
