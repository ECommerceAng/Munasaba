import { Component, inject } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';

/** Shows a supplier whether their account is pending / rejected / suspended. */
@Component({
  selector: 'app-account-status',
  standalone: false,
  templateUrl: './account-status.html',
  styleUrl: '../auth-page.scss',
})
export class AccountStatus {
  protected readonly auth = inject(AuthService);
}
