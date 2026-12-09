import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';
import { AccountRoutingModule } from './account-routing-module';
import { MyReviewsComponent } from './pages/my-reviews/my-reviews';
import { Login } from './pages/login/login';
import { Register } from './pages/register/register';
import { ForgotPassword } from './pages/forgot-password/forgot-password';
import { AccountStatus } from './pages/account-status/account-status';

@NgModule({
  declarations: [MyReviewsComponent, Login, Register, ForgotPassword, AccountStatus],
  imports: [SharedModule, AccountRoutingModule],
})
export class AccountModule {}
