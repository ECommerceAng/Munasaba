import { Component, ElementRef, HostListener, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { Currency } from '@core/i18n/currency.service';
import { PreferencesService } from '@core/preferences/preferences.service';

/**
 * One navbar item. `key` is translated with the `translate` pipe.
 * An item with `children` is shown as a small dropdown.
 */
export interface NavItem {
  key: string;
  path?: string;
  query?: Record<string, string>;
  children?: NavItem[];
}

/** Which navbar to show. Every user type gets its own set of links. */
export type NavMode =
  | 'guest'
  | 'customer'
  | 'equipmentOwner'
  | 'serviceProvider'
  | 'pendingSupplier'
  | 'admin';

/*
 * ONE shared navbar for the whole site (public, seller and admin layouts).
 * The links change by user type, so each layout only writes <app-navbar />.
 * To add a page for a user type, add one line to NAV_LINKS below.
 */
const MARKETPLACE: NavItem = {
  key: 'nav.marketplace',
  children: [
    { key: 'All equipment', path: '/marketplace/products' },
    { key: 'For sale', path: '/marketplace/products', query: { offerType: 'sale' } },
    { key: 'For rent', path: '/marketplace/products', query: { offerType: 'rent' } },
    { key: 'Compare products', path: '/marketplace/compare' },
    { key: 'Advanced search', path: '/marketplace/search' },
  ],
};

const DISCOVER: NavItem = {
  key: 'Discover',
  children: [
    { key: 'Packages', path: '/packages' },
    { key: 'Companies', path: '/companies' },
    { key: 'About us', path: '/about' },
    { key: 'Contact us', path: '/contact' },
  ],
};

const NAV_LINKS: Record<NavMode, NavItem[]> = {
  // Visitor (not signed in)
  guest: [
    MARKETPLACE,
    { key: 'nav.venues', path: '/venues' },
    { key: 'nav.services', path: '/services' },
    { key: 'nav.catering', path: '/catering' },
    DISCOVER,
  ],

  // Customer: browse + plan events
  customer: [
    MARKETPLACE,
    { key: 'nav.venues', path: '/venues' },
    { key: 'nav.services', path: '/services' },
    { key: 'nav.catering', path: '/catering' },
    { key: 'nav.myEvents', path: '/events' },
    DISCOVER,
  ],

  // Company type 1: equipment owner (sells and rents equipment)
  equipmentOwner: [
    { key: 'Dashboard', path: '/seller/home' },
    { key: 'nav.myProducts', path: '/seller/manage-products' },
    { key: 'nav.inventory', path: '/seller/inventory-management' },
    { key: 'nav.orders', path: '/seller/orders' },
    { key: 'nav.rentalRequests', path: '/seller/rentals' },
    {
      key: 'Workspace',
      children: [
        { key: 'nav.availability', path: '/seller/availability' },
        { key: 'Price requests', path: '/seller/quotes' },
        { key: 'Rental contracts', path: '/seller/contracts' },
        { key: 'Packages', path: '/seller/packages' },
        { key: 'RFQs & bidding', path: '/seller/rfqs' },
        { key: 'Financial reports', path: '/seller/reports' },
        { key: 'AI seller tools', path: '/ai/seller-assistant' },
        { key: 'nav.myCompany', path: '/seller/company' },
      ],
    },
  ],

  // Company type 2: service provider (venues, catering, photography...)
  serviceProvider: [
    { key: 'Dashboard', path: '/seller/home' },
    { key: 'nav.myServices', path: '/seller/services' },
    { key: 'nav.bookingRequests', path: '/seller/manage-bookings' },
    { key: 'Service availability', path: '/seller/service-availability' },
    {
      key: 'Workspace',
      children: [
        { key: 'Packages', path: '/seller/packages' },
        { key: 'RFQs & bidding', path: '/seller/rfqs' },
        { key: 'Financial reports', path: '/seller/reports' },
        { key: 'nav.myCompany', path: '/seller/company' },
      ],
    },
  ],

  // Company still waiting for admin approval
  pendingSupplier: [
    { key: 'nav.accountStatus', path: '/account/status' },
    { key: 'nav.myCompany', path: '/seller/company' },
    { key: 'Contact us', path: '/contact' },
  ],

  // Platform admin
  admin: [
    { key: 'Overview', path: '/admin' },
    { key: 'Users', path: '/admin/users' },
    { key: 'Companies', path: '/admin/companies' },
    { key: 'Products', path: '/admin/products' },
    { key: 'Services & venues', path: '/admin/services' },
    {
      key: 'Manage',
      children: [
        { key: 'Categories', path: '/admin/categories' },
        { key: 'Orders & rentals', path: '/admin/transactions' },
        { key: 'Bookings', path: '/admin/bookings' },
        { key: 'Contact inbox', path: '/account/support-inbox' },
        { key: 'Visit marketplace', path: '/marketplace/products' },
      ],
    },
  ],
};

/** Shared links in the name dropdown. */
const ACCOUNT_COMMON: NavItem[] = [
  { key: 'nav.profile', path: '/account/profile' },
  { key: 'nav.security', path: '/account/biometrics' },
];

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
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected menuOpen = false;

  /** Which user type is signed in. */
  protected readonly mode = computed<NavMode>(() => {
    if (!this.auth.isLoggedIn() || !this.auth.profile()) return 'guest';
    if (this.auth.isAdmin()) return 'admin';
    if (this.auth.isSupplier()) {
      const status = this.auth.profile()?.status;
      if (status !== 'approved' && status !== 'active') return 'pendingSupplier';
      return this.auth.role() === 'equipmentOwner' ? 'equipmentOwner' : 'serviceProvider';
    }
    return 'customer';
  });

  protected readonly links = computed(() => NAV_LINKS[this.mode()]);

  /** Small badge next to the logo, so it is clear which workspace you are in. */
  protected readonly badge = computed(() => {
    switch (this.mode()) {
      case 'admin':
        return 'Admin';
      case 'equipmentOwner':
        return 'Equipment company';
      case 'serviceProvider':
        return 'Service company';
      case 'pendingSupplier':
        return 'Pending approval';
      default:
        return '';
    }
  });

  /** Visitors and customers get the shopping tools (search, wishlist, cart). */
  protected readonly shopper = computed(() => this.mode() === 'guest' || this.mode() === 'customer');

  /** Links inside the name dropdown, by user type. */
  protected readonly accountLinks = computed<NavItem[]>(() => {
    switch (this.mode()) {
      case 'admin':
        return [
          { key: 'nav.adminPanel', path: '/admin' },
          { key: 'Contact inbox', path: '/account/support-inbox' },
          ...ACCOUNT_COMMON,
        ];
      case 'pendingSupplier':
        return [
          { key: 'nav.myCompany', path: '/seller/company' },
          { key: 'nav.accountStatus', path: '/account/status' },
          ...ACCOUNT_COMMON,
        ];
      case 'equipmentOwner':
      case 'serviceProvider':
        return [
          { key: 'Dashboard', path: '/seller/home' },
          { key: 'nav.myCompany', path: '/seller/company' },
          { key: 'nav.accountStatus', path: '/account/status' },
          { key: 'Visit marketplace', path: '/marketplace/products' },
          ...ACCOUNT_COMMON,
        ];
      default:
        return [
          ...ACCOUNT_COMMON,
          { key: 'nav.addresses', path: '/account/addresses' },
          { key: 'nav.myEvents', path: '/events' },
          { key: 'nav.myOrders', path: '/shop/orders' },
          { key: 'nav.myBookings', path: '/services/my-bookings' },
          { key: 'nav.myRentals', path: '/rentals/my' },
          { key: 'Product quotes', path: '/shop/quotes' },
          { key: 'RFQs & bidding', path: '/shop/rfqs' },
          { key: 'Rental contracts', path: '/account/contracts' },
          { key: 'AI equipment tools', path: '/ai/equipment' },
          { key: 'nav.myReviews', path: '/account/my-reviews' },
        ];
      }
      const links: NavLink[] = [{key:'Dashboard',path:'/seller/home'}];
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
    return this.browseLinks;
  });

  /** Additional supplier pages in the main navbar, scoped to the current role. */
  protected readonly supplierPageLinks = computed<NavLink[]>(() => {
    if (!this.auth.isLoggedIn() || !this.approvedSupplier()) return [];
    const pages: NavLink[] = this.auth.role() === 'equipmentOwner'
      ? [
          { key: 'Price requests', path: '/seller/quotes' },
          { key: 'Rental contracts', path: '/seller/contracts' },
        ]
      : [{ key: 'Service availability', path: '/seller/service-availability' }];
    return [
      ...pages,
      { key: 'Packages', path: '/seller/packages' },
      { key: 'RFQs & bidding', path: '/seller/rfqs' },
      { key: 'Financial reports', path: '/seller/reports' },
      { key: 'nav.myCompany', path: '/seller/company' },
    ];
  });

  /** Links inside the name dropdown. */
  protected readonly menuLinks = computed<NavLink[]>(() => {
    const common: NavLink[] = [
      { key: 'nav.profile', path: '/account/profile' },
      { key: 'nav.security', path: '/account/biometrics' },
    ];
    if (this.auth.isAdmin()) return [{ key: 'nav.adminPanel', path: '/admin' }, {key:'Contact inbox',path:'/account/support-inbox'}, ...common];
    if (this.auth.isSupplier()) {
      if(!this.approvedSupplier())return [{key:'nav.myCompany',path:'/seller/company'},{key:'nav.accountStatus',path:'/account/status'},...common];
      return [
        {key:'Dashboard',path:'/seller/home'},
        {key:'AI assistant',path:'/ai/assistant'},
        {key:'Financial reports',path:'/seller/reports'},
        ...(this.auth.canManageEquipment()?[{key:'Price requests',path:'/seller/quotes'},{key:'Rental contracts',path:'/seller/contracts'},{key:'AI seller tools',path:'/ai/seller-assistant'}]:[{key:'Service availability',path:'/seller/service-availability'}]),
        {key:'Packages',path:'/seller/packages'},
        {key:'RFQs & bidding',path:'/seller/rfqs'},
        {key:'Visit marketplace',path:'/marketplace/products'},
        { key: 'nav.myCompany', path: '/seller/company' }, { key: 'nav.accountStatus', path: '/account/status' }, ...common];
    }
    return [
      ...common,
      { key: 'nav.addresses', path: '/account/addresses' },
      { key: 'nav.myEvents', path: '/events' },
      { key: 'nav.cart', path: '/shop/cart' },
      { key: 'nav.myOrders', path: '/shop/orders' },
      { key: 'Delivery tracking', path: '/shop/delivery' },
      { key: 'Product quotes', path: '/shop/quotes' },
      {key:'RFQs & bidding',path:'/shop/rfqs'},
      {key:'Rental contracts',path:'/account/contracts'},
      {key:'AI equipment tools',path:'/ai/equipment'},
      {key:'AI assistant',path:'/ai/assistant'},
      { key: 'nav.myBookings', path: '/services/my-bookings' },
      { key: 'nav.myRentals', path: '/rentals/my' },
      { key: 'nav.wishlist', path: '/marketplace/wishlist' },
      { key: 'nav.myReviews', path: '/account/my-reviews' },
    ];
  });

  /** Small label under the name, so the coach can see which user type is signed in. */
  protected readonly roleKey = computed(() => `role.${this.auth.role() ?? 'customer'}`);

  /** Global search from the navbar. */
  searchFor(term: string): void {
    const q = term.trim();
    this.router.navigate(['/marketplace/search'], q ? { queryParams: { q } } : {});
  }

  /** Close the dropdown (and the mobile menu) after a link inside it is clicked. */
  closeMenus(event: Event): void {
    (event.currentTarget as HTMLElement).closest('details')?.removeAttribute('open');
    this.menuOpen = false;
  }

  /** Clicking anywhere outside closes the open dropdowns; opening one closes the others. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as Node;
    const clicked = (target as HTMLElement).closest?.('details');
    this.host.nativeElement.querySelectorAll('details[open]').forEach((d) => {
      if (d !== clicked) d.removeAttribute('open');
    });
  }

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
