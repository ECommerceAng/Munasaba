import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { authGuard, guestGuard } from '@core/auth/auth.guard';
import { MyReviewsComponent } from './pages/my-reviews/my-reviews';
import { Login } from './pages/login/login';
import { Register } from './pages/register/register';
import { ForgotPassword } from './pages/forgot-password/forgot-password';
import { AccountStatus } from './pages/account-status/account-status';

const routes: Routes = [
  { path: 'my-reviews', component: MyReviewsComponent },
  { path: 'login', component: Login, canActivate: [guestGuard] },
  { path: 'register', component: Register, canActivate: [guestGuard] },
  { path: 'forgot-password', component: ForgotPassword },
  { path: 'status', component: AccountStatus, canActivate: [authGuard] },
  { path: '', redirectTo: 'my-reviews', pathMatch: 'full' },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class AccountRoutingModule {}
