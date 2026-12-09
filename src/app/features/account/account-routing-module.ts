import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { authGuard, guestGuard, unverifiedGuard } from '@core/auth/auth.guard';
import { MyReviewsComponent } from './pages/my-reviews/my-reviews';
import { Login } from './pages/login/login';
import { Register } from './pages/register/register';
import { ForgotPassword } from './pages/forgot-password/forgot-password';
import { AccountStatus } from './pages/account-status/account-status';
import { Profile } from './pages/profile/profile';
import { VerifyEmail } from './pages/verify-email/verify-email';
import { Biometrics } from './pages/biometrics/biometrics';
import { Addresses } from './pages/addresses/addresses';

const routes: Routes = [
  { path: 'my-reviews', component: MyReviewsComponent },
  { path: 'login', component: Login, canActivate: [guestGuard] },
  { path: 'register', component: Register, canActivate: [guestGuard] },
  { path: 'forgot-password', component: ForgotPassword },
  { path: 'verify-email', component: VerifyEmail, canActivate: [unverifiedGuard] },
  { path: 'status', component: AccountStatus, canActivate: [authGuard] },
  { path: 'profile', component: Profile, canActivate: [authGuard] },
  { path: 'addresses', component: Addresses, canActivate: [authGuard] },
  { path: 'biometrics', component: Biometrics, canActivate: [authGuard] },
  { path: '', pathMatch: 'full', redirectTo: 'my-reviews' },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class AccountRoutingModule {}
