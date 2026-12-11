import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  provideRouter,
} from '@angular/router';
import { of, Subject } from 'rxjs';
import { AuthService } from './auth.service';
import { AppUser, UserRole } from '../models/user.model';
import { customerGuard, roleGuard } from './auth.guard';
import { accountSession } from './account-access.testing';
import { SharedModule } from '@shared/shared-module';
import { Navbar } from '@shared/components/navbar/navbar';
import { PreferencesService } from '../preferences/preferences.service';

describe('Account and role policy', () => {
  const roles: UserRole[] = ['customer', 'equipmentOwner', 'serviceProvider', 'admin'];
  for (const role of roles) {
    it.each(roles)(`${role} may use only its own private role (%s)`, (allowed) => {
      const { auth } = accountSession(role);
      if (role === allowed) expect(auth.requireAccount([allowed]).role).toBe(role);
      else expect(() => auth.requireAccount([allowed])).toThrow('role');
    });
  }
  it('rejects signed-out, unverified and mismatched Firebase identities', () => {
    const { auth, user, firebase } = accountSession();
    firebase.set(null);
    expect(() => auth.requireAccount(['customer'])).toThrow('Sign in');
    firebase.set({ uid: 'someone-else', emailVerified: true });
    expect(() => auth.requireAccount(['customer'])).toThrow('Sign in');
    firebase.set({ uid: 'uid-1', emailVerified: false });
    user.update((u) => ({ ...u!, emailVerified: false }));
    expect(() => auth.requireAccount(['customer'])).toThrow('Sign in');
  });
  it('lets pending suppliers set up a company but blocks operations and suspended accounts', () => {
    const { auth, user } = accountSession('equipmentOwner', '1', 'pending');
    expect(() => auth.requireAccount(['equipmentOwner'])).toThrow('not active');
    expect(auth.requireAccount(['equipmentOwner'], true).id).toBe('1');
    user.update((u) => ({ ...u!, status: 'suspended' }));
    expect(() => auth.requireAccount(['equipmentOwner'], true)).toThrow('not active');
  });
  it('does not let self-profile editing change the ID, role or approval status', async () => {
    const session = accountSession();
    const update = vi.fn((_id: string, body: Partial<AppUser>) =>
      of({ ...session.user()!, ...body }),
    );
    Object.assign(session.auth, { usersApi: { update } });
    await session.auth.updateProfile({
      id: '99',
      role: 'admin',
      status: 'approved',
      firebaseUid: 'forged',
      fullName: 'Updated',
    });
    expect(update).toHaveBeenCalledWith('1', { fullName: 'Updated' });
    expect(session.user()).toMatchObject({
      id: '1',
      role: 'customer',
      status: 'active',
      firebaseUid: 'uid-1',
    });
  });
  it('never replaces account B with a late profile-save response for account A', async () => {
    const session = accountSession();
    const original = session.user()!;
    const response = new Subject<AppUser>();
    Object.assign(session.auth, { usersApi: { update: () => response } });
    const pending = session.auth.updateProfile({ fullName: 'Account A' });
    const rejected = expect(pending).rejects.toThrow('account changed');
    session.user.set({ ...original, id: '2', firebaseUid: 'uid-2' });
    session.firebase.set({ uid: 'uid-2', emailVerified: true });
    response.next({ ...original, fullName: 'Account A' });
    await rejected;
    expect(session.user()?.id).toBe('2');
  });
});

describe('Private navigation and direct route access', () => {
  for (const role of ['customer', 'equipmentOwner', 'serviceProvider'] as UserRole[]) {
    it(`shows only the navigation appropriate to ${role}`, () => {
      const { auth } = accountSession(role);
      TestBed.configureTestingModule({
        imports: [SharedModule],
        providers: [
          provideRouter([]),
          { provide: AuthService, useValue: auth },
          {
            provide: PreferencesService,
            useValue: {
              language: { lang: () => 'en' },
              currency: { currency: () => 'JOD', currencies: ['JOD'] },
            },
          },
        ],
      });
      const fixture = TestBed.createComponent(Navbar);
      fixture.detectChanges();
      const links = [...fixture.nativeElement.querySelectorAll('a')].map((a: unknown) =>
        (a as HTMLAnchorElement).getAttribute('href'),
      );
      expect(links.includes('/shop/cart')).toBe(role === 'customer');
      expect(links.includes('/events')).toBe(role === 'customer');
      expect(links.includes('/seller/services')).toBe(role === 'serviceProvider');
      expect(links.includes('/seller/manage-bookings')).toBe(role === 'serviceProvider');
      expect(links.includes('/seller/manage-products')).toBe(role === 'equipmentOwner');
      expect(links.includes('/account/addresses')).toBe(role === 'customer');
      expect(links.some((l) => l === '/marketplace' || l === '/marketplace/products')).toBe(true);
    });
  }
  it.each(['equipmentOwner', 'serviceProvider'] as UserRole[])(
    'blocks %s from opening customer pages by URL',
    async (role) => {
      const { auth } = accountSession(role);
      TestBed.configureTestingModule({
        providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
      });
      const result = await TestBed.runInInjectionContext(() =>
        customerGuard({} as ActivatedRouteSnapshot, { url: '/shop/orders' } as RouterStateSnapshot),
      );
      expect(TestBed.inject(Router).serializeUrl(result as never)).toBe('/');
    },
  );
  it('blocks a service provider from the equipment workspace', async () => {
    const { auth } = accountSession('serviceProvider');
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }],
    });
    const result = await TestBed.runInInjectionContext(() =>
      roleGuard(['equipmentOwner'])(
        {} as ActivatedRouteSnapshot,
        { url: '/seller/inventory-management' } as RouterStateSnapshot,
      ),
    );
    expect(TestBed.inject(Router).serializeUrl(result as never)).toBe('/');
  });
});
