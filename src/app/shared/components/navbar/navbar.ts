import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { Currency } from '@core/i18n/currency.service';
import { PreferencesService } from '@core/preferences/preferences.service';

/** One navbar link. `key` is a translation key in core/i18n/translations.ts */
interface NavLink {
  key: string;
  path: string;
}

@Component({
  selector: 'app-navbar',
  standalone: false,
  templateUrl: './navbar.html',
  styleUrl: './navbar.scss',
})
export class Navbar {
  protected readonly auth = inject(AuthService);
  protected readonly prefs = inject(PreferencesService);
  private readonly router = inject(Router);
  protected menuOpen = false;

  /** Pages anyone can browse (guest + customer). Add / remove links here. */
  private readonly browseLinks: NavLink[] = [
    { key: 'nav.home', path: '/home' },
    { key: 'nav.marketplace', path: '/marketplace/products' },
    { key: 'nav.venues', path: '/venues' },
    { key: 'nav.services', path: '/services' },
    { key: 'nav.catering', path: '/catering' },
    { key: 'nav.companies', path: '/companies' },
  ];

  private readonly approvedSupplier = computed(() => {
    const status = this.auth.profile()?.status;
    return this.auth.isSupplier() && (status === 'approved' || status === 'active');
  });

  /** Main links, different for each user type. */
  protected readonly links = computed<NavLink[]>(() => {
    if (!this.auth.isLoggedIn()) return this.browseLinks;

    if (this.auth.isAdmin()) {
      return [
        { key: 'nav.adminPanel', path: '/admin' },
        { key: 'nav.marketplace', path: '/marketplace/products' },
        { key: 'nav.companies', path: '/companies' },
      ];
    }

    if (this.auth.isSupplier()) {
      if (!this.approvedSupplier()) {
        // Waiting for admin approval: only company setup + status
        return [
          { key: 'nav.accountStatus', path: '/account/status' },
          { key: 'nav.myCompany', path: '/seller/company' },
        ];
      }
      const links: NavLink[] = [{ key: 'nav.myCompany', path: '/seller/company' }];
      if (this.auth.role() === 'equipmentOwner') {
        links.push(
          { key: 'nav.myProducts', path: '/seller/manage-products' },
          { key: 'nav.inventory', path: '/seller/inventory-management' },
          { key: 'nav.orders', path: '/seller/orders' },
          { key: 'nav.rentalRequests', path: '/seller/rentals' },
          { key: 'nav.availability', path: '/seller/availability' },
        );
      } else {
        links.push(
          { key: 'nav.myServices', path: '/seller/services' },
          { key: 'nav.bookingRequests', path: '/seller/manage-bookings' },
        );
      }
      return links;
    }

    // Customer: browse + start planning an event
    return [...this.browseLinks.slice(1), { key: 'nav.myEvents', path: '/events' }];
  });

  /** Links inside the name dropdown. */
  protected readonly menuLinks = computed<NavLink[]>(() => {
    const common: NavLink[] = [
      { key: 'nav.profile', path: '/account/profile' },
      { key: 'nav.security', path: '/account/biometrics' },
    ];
    if (this.auth.isAdmin()) return [{ key: 'nav.adminPanel', path: '/admin' }, ...common];
    if (this.auth.isSupplier()) {
      return [{ key: 'nav.myCompany', path: '/seller/company' }, { key: 'nav.accountStatus', path: '/account/status' }, ...common];
    }
    return [
      ...common,
      { key: 'nav.addresses', path: '/account/addresses' },
      { key: 'nav.myEvents', path: '/events' },
      { key: 'nav.cart', path: '/shop/cart' },
      { key: 'nav.myOrders', path: '/shop/orders' },
      { key: 'nav.rfqs', path: '/shop/rfqs' },
      { key: 'nav.myBookings', path: '/services/my-bookings' },
      { key: 'nav.myRentals', path: '/rentals/my' },
      { key: 'nav.wishlist', path: '/marketplace/wishlist' },
      { key: 'nav.myReviews', path: '/account/my-reviews' },
    ];
  });

  /** Small label under the name, so the coach can see which user type is signed in. */
  protected readonly roleKey = computed(() => `role.${this.auth.role() ?? 'customer'}`);

  toggleLanguage(): void {
    this.prefs.setLanguage(this.prefs.language.lang() === 'ar' ? 'en' : 'ar');
  }

  changeCurrency(value: string): void {
    this.prefs.setCurrency(value as Currency);
  }

  async logout(): Promise<void> {
    await this.auth.logout();
    this.router.navigate(['/home']);
  }
}
