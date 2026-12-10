import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { UserRole } from '../models/user.model';
import { AuthService } from './auth.service';

/** Only signed-in users. Others go to login and come back after. */
export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready;
  if (!auth.isLoggedIn()) {
    return router.createUrlTree(['/account/login'], { queryParams: { returnUrl: state.url } });
  }
  return auth.emailVerified() ? true : router.createUrlTree(['/account/verify-email']);
};

/** Logged in but email not confirmed yet (verify-email page). */
export const unverifiedGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready;
  if (!auth.isLoggedIn()) return router.createUrlTree(['/account/login']);
  return auth.emailVerified() ? router.createUrlTree([auth.homeUrlFor(auth.profile())]) : true;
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
 * `allowPending: true` also lets pending/rejected users in (e.g. to set up their company).
 */
export function roleGuard(
  roles: UserRole[],
  options: { allowPending?: boolean } = {},
): CanActivateFn {
  return async (_route, state) => {
    const auth = inject(AuthService);
    const router = inject(Router);
    await auth.ready;

    if (!auth.isLoggedIn()) {
      return router.createUrlTree(['/account/login'], { queryParams: { returnUrl: state.url } });
    }
    if (!auth.emailVerified()) {
      return router.createUrlTree(['/account/verify-email']);
    }
    const user = auth.profile();
    if (!user || !roles.includes(user.role)) {
      return router.createUrlTree(['/']);
    }
    const ok = user.status === 'active' || user.status === 'approved';
    const pendingOk = options.allowPending && ['pending', 'rejected'].includes(user.status);
    if (!ok && !pendingOk) {
      return router.createUrlTree(['/account/status']);
    }
    return true;
  };
}

/** Customer operations are unavailable to supplier and admin accounts. */
export const customerGuard = roleGuard(['customer']);

/** For seller pages that need an approved account (use on child routes). */
export const approvedGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready;
  const status = auth.profile()?.status;
  return status === 'active' || status === 'approved'
    ? true
    : router.createUrlTree(['/account/status']);
};
