import { Component, inject } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';

/** Seller dashboard home. Teammates add their links/cards here. */
@Component({
  selector: 'app-seller-home',
  standalone: false,
  templateUrl: './seller-home.html',
  styleUrl: '../seller-page.scss',
})
export class SellerHome {
  protected readonly auth = inject(AuthService);
}
