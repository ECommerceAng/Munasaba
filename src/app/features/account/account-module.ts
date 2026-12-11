import { AccountActivityPage } from './pages/account-activity';
import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';
import { AccountRoutingModule } from './account-routing-module';
import { MyReviewsComponent } from './pages/my-reviews/my-reviews';
import { Login } from './pages/login/login';
import { Register } from './pages/register/register';
import { ForgotPassword } from './pages/forgot-password/forgot-password';
import { AccountStatus } from './pages/account-status/account-status';
import { Profile } from './pages/profile/profile';
import { VerifyEmail } from './pages/verify-email/verify-email';
import { Recaptcha } from './components/recaptcha/recaptcha';
import { PasswordStrength } from './components/password-strength/password-strength';
import { FaceScanner } from './components/face-scanner/face-scanner';
import { Biometrics } from './pages/biometrics/biometrics';
import { Addresses } from './pages/addresses/addresses';
import { AccountHome } from './pages/account-home';

@NgModule({
  declarations: [AccountHome, AccountActivityPage, MyReviewsComponent, Login, Register, ForgotPassword, AccountStatus, Profile, Addresses, VerifyEmail, Recaptcha, PasswordStrength, FaceScanner, Biometrics],
  imports: [SharedModule, AccountRoutingModule],
})
export class AccountModule {}
