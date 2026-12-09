import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { AccountRoutingModule } from './account-routing-module';
import { Login } from './pages/login/login';
import { Register } from './pages/register/register';
import { ForgotPassword } from './pages/forgot-password/forgot-password';

@NgModule({
  declarations: [Login, Register, ForgotPassword],
  imports: [SharedModule, AccountRoutingModule],
})
export class AccountModule {}
