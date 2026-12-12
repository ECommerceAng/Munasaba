import { Component, OnInit, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';

interface AccountTile {
  key: string;
  hint: string;
  path: string;
  icon: string;
}

/** Customer account hub: one place to reach every customer page. Other roles go to their profile. */
@Component({
  selector: 'app-account-home',
  standalone: false,
  templateUrl: './account-home.html',
  styleUrl: './account-home.scss',
})
export class AccountHome implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly firstName = computed(() => (this.auth.profile()?.fullName || '').trim().split(/\s+/)[0] || '');

  protected readonly main: AccountTile[] = [
    { key: 'nav.myOrders', hint: 'Purchases and delivery', path: '/shop/orders', icon: '🛍' },
    { key: 'nav.myBookings', hint: 'Services, venues and catering', path: '/services/my-bookings', icon: '📅' },
    { key: 'nav.myRentals', hint: 'Rental requests and returns', path: '/rentals/my', icon: '📦' },
    { key: 'nav.myEvents', hint: 'Plans, budget and team', path: '/events', icon: '🎉' },
  ];

  protected readonly more: AccountTile[] = [
    { key: 'Wishlist', hint: 'Saved for later', path: '/marketplace/wishlist', icon: '♡' },
    { key: 'Notifications', hint: 'Status updates', path: '/account/notifications', icon: '🔔' },
    { key: 'nav.myReviews', hint: 'Your ratings', path: '/account/my-reviews', icon: '★' },
    { key: 'Product quotes', hint: 'Price requests', path: '/shop/quotes', icon: '💬' },
    { key: 'RFQs & bidding', hint: 'Offers from companies', path: '/shop/rfqs', icon: '📨' },
    { key: 'AI shopping assistant', hint: 'Find, compare and buy', path: '/ai/assistant', icon: '🤖' },
    { key: 'AI quote analyzer', hint: 'Hidden costs and terms', path: '/ai/quote-analyzer', icon: '🔍' },
    { key: 'Rental contracts', hint: 'Signed agreements', path: '/account/contracts', icon: '📝' },
    { key: 'nav.addresses', hint: 'Delivery addresses', path: '/account/addresses', icon: '📍' },
    { key: 'nav.profile', hint: 'Name, phone and email', path: '/account/profile', icon: '👤' },
    { key: 'nav.security', hint: 'Passkeys and face login', path: '/account/biometrics', icon: '🔒' },
  ];

  async ngOnInit(): Promise<void> {
    await this.auth.ready;
    if (!this.auth.canUseCustomerFeatures()) {
      await this.router.navigate(['/account/profile'], { replaceUrl: true });
    }
  }
}
