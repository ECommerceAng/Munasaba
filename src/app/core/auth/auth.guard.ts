import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { UserRole } from '../models/user.model';
import { AuthService } from './auth.service';

/** Only signed-in users. Others go to login and come back after. */
export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready;
  return auth.isLoggedIn()
    ? true
    : router.createUrlTree(['/account/login'], { queryParams: { returnUrl: state.url } });
};

/** Only signed-out users (login / register pages). */
export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready;
  return auth.isLoggedIn() ? router.createUrlTree([auth.homeUrlFor(auth.profile())]) : true;
};

/**
 * Only users whose role is in `roles`, and whose account is approved/active.
 * Usage: canActivate: [roleGuard(['admin'])]
 */
export function roleGuard(roles: UserRole[]): CanActivateFn {
  return async (_route, state) => {
    const auth = inject(AuthService);
    const router = inject(Router);
    await auth.ready;

    if (!auth.isLoggedIn()) {
      return router.createUrlTree(['/account/login'], { queryParams: { returnUrl: state.url } });
    }
    const user = auth.profile();
    if (!user || !roles.includes(user.role)) {
      return router.createUrlTree(['/']);
    }
    if (user.status !== 'active' && user.status !== 'approved') {
      return router.createUrlTree(['/account/status']);
    }
    return true;
  };
}
