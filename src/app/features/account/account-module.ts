import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { AccountRoutingModule } from './account-routing-module';
import { Login } from './pages/login/login';
import { Register } from './pages/register/register';
import { ForgotPassword } from './pages/forgot-password/forgot-password';
import { AccountStatus } from './pages/account-status/account-status';
import { Profile } from './pages/profile/profile';
import { Addresses } from './pages/addresses/addresses';

@NgModule({
  declarations: [Login, Register, ForgotPassword, AccountStatus, Profile, Addresses],
  imports: [SharedModule, AccountRoutingModule],
})
export class AccountModule {}
