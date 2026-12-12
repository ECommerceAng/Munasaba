import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { LanguageService } from '@core/i18n/language.service';
import { SupplierWorkspaceService, SupplierSnapshot, supplierRevenue } from '../../data-access/supplier-workspace.service';
import { AuthService } from '@core/auth/auth.service';

/** Seller dashboard home. Teammates add their links/cards here. */
@Component({
  selector: 'app-seller-home',
  standalone: false,
  templateUrl: './seller-home.html',
  styleUrls: ['../seller-page.scss', './seller-home.scss'],
})
export class SellerHome implements OnInit {
  private workspace=inject(SupplierWorkspaceService);
  data=signal<SupplierSnapshot|null>(null);readonly error = signal('');readonly loading = signal(true);
  async ngOnInit(){try{this.data.set(await this.workspace.load());}catch(e){this.error.set(e instanceof Error?e.message:'Could not load dashboard.');}finally{this.loading.set(false);}}
  get revenue(){return this.data()?supplierRevenue(this.data()!):{total:0,sales:0,rentals:0,bookings:0};}
  get pending(){const d=this.data();return (d?.orders.filter(o=>o.orderStatus==='pending').length||0)+(d?.rentals.filter(r=>r.rentalStatus==='pending').length||0)+(d?.bookings.filter(b=>b.status==='pending').length||0);}

  protected readonly auth = inject(AuthService);
  private readonly language = inject(LanguageService);
  readonly pendingCounts = computed(() => {
    const d = this.data();
    return { orders: d?.orders.filter(o => o.orderStatus === 'pending').length || 0,
      rentals: d?.rentals.filter(r => r.rentalStatus === 'pending').length || 0,
      bookings: d?.bookings.filter(b => b.status === 'pending').length || 0 };
  });
  readonly revenueChart = computed(() => {
    const revenue = this.revenue;
    const parts = [
      { label: 'Sales', value: revenue.sales, color: '#a41f49' },
      { label: 'Rentals', value: revenue.rentals, color: '#dc839f' },
      { label: 'Bookings', value: revenue.bookings, color: '#dfbe87' },
    ];
    let offset = 0;
    const stops = parts.map(part => {
      const start = offset; offset += revenue.total > 0 ? part.value / revenue.total * 100 : 0;
      return `${part.color} ${start}% ${offset}%`;
    });
    return { parts, total: revenue.total, background: revenue.total > 0 ? `conic-gradient(${stops.join(',')})` : '#f1ebe7' };
  });
  readonly requestChart = computed(() => {
    const d = this.data(), today = new Date();
    const dates = [...(d?.orders || []), ...(d?.rentals || []), ...(d?.bookings || [])].map(row => new Date(row.createdAt));
    const months = Array.from({ length: 6 }, (_, index) => {
      const date = new Date(today.getFullYear(), today.getMonth() - 5 + index, 1);
      const count = dates.filter(value => Number.isFinite(value.getTime()) && value.getFullYear() === date.getFullYear() && value.getMonth() === date.getMonth()).length;
      return { label: new Intl.DateTimeFormat(this.language.language() === 'ar' ? 'ar-JO' : 'en', { month: 'short' }).format(date), count };
    });
    const max = Math.max(1, ...months.map(month => month.count));
    return { months: months.map(month => ({ ...month, height: month.count / max * 116 })), max, total: months.reduce((sum, month) => sum + month.count, 0) };
  });
  private readonly actions = [
    { scope: 'company', title: 'My company', description: 'Update your company profile and contact details.', path: '/seller/company', icon: 'M4 21V3h12v18M8 7h4M8 11h4M8 15h4M16 9h4v12M2 21h20' },
    { scope: 'equipment', title: 'Manage products', description: 'Publish products for sale or rental.', path: '/seller/manage-products', icon: 'm12 3 9 5v8l-9 5-9-5V8l9-5Zm0 10 9-5M12 13 3 8m9 5v8' },
    { scope: 'equipment', title: 'Inventory', description: 'Review available stock and committed units.', path: '/seller/inventory-management', icon: 'M3 3h7v7H3V3Zm11 0h7v7h-7V3ZM3 14h7v7H3v-7Zm11 0h7v7h-7v-7Z' },
    { scope: 'equipment', title: 'Orders', description: 'Confirm orders and record shipping and delivery.', path: '/seller/orders', icon: 'M5 7h14l1 14H4L5 7Zm3 0V5a4 4 0 0 1 8 0v2' },
    { scope: 'equipment', title: 'Price requests', description: 'Send quotes with a clear price and expiry date.', path: '/seller/quotes', icon: 'M4 3h16v14H9l-5 4V3Zm4 5h8M8 12h5' },
    { scope: 'equipment', title: 'Rentals', description: 'Approve requests, record delivery, and settle returns.', path: '/seller/rentals', icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l4 2' },
    { scope: 'equipment', title: 'Availability', description: 'Block maintenance periods and review reservations.', path: '/seller/availability', icon: 'M4 5h16v16H4V5Zm3-3v6m10-6v6M4 10h16m-12 4h3m2 3h3' },
    { scope: 'equipment', title: 'Rental contracts', description: 'Review contracts for your company rentals.', path: '/seller/contracts', icon: 'M5 2h10l4 4v16H5V2Zm10 0v5h4M8 11h8m-8 4h8m-8 4h5' },
    { scope: 'equipment', title: 'Equipment tracking', description: 'Track stock, location, condition and rental handover from one place.', path: '/ai/inventory-tracking', icon: 'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M7 12h10' },
    { scope: 'services', title: 'Manage services', description: 'Manage services, venues and catering.', path: '/seller/services', icon: 'm12 3 3 6 6 3-6 3-3 6-3-6-6-3 6-3 3-6Z' },
    { scope: 'services', title: 'Manage bookings', description: 'Review requests and record completed bookings.', path: '/seller/manage-bookings', icon: 'M4 5h16v16H4V5Zm3-3v6m10-6v6M4 10h16m-12 5 3 3 5-5' },
    { scope: 'services', title: 'Service availability', description: 'Manage closed slots and review your booking calendar.', path: '/seller/service-availability', icon: 'M4 5h16v16H4V5Zm3-3v6m10-6v6M4 10h16m-9 4h6' },
    { scope: 'all', title: 'Financial reports', description: 'Review paid orders and sales totals.', path: '/seller/reports', icon: 'M4 3v18h17M8 17v-5m5 5V8m5 9V4' },
    { scope: 'all', title: 'Packages', description: 'Manage packages offered by your company.', path: '/seller/packages', icon: 'M3 8h18v5H3V8Zm2 5v8h14v-8M12 8v13M12 8H8a3 3 0 1 1 3-3l1 3Zm0 0h4a3 3 0 1 0-3-3l-1 3Z' },
    { scope: 'all', title: 'RFQs & bidding', description: 'Review quotation requests addressed to your company and submit offers.', path: '/seller/rfqs', icon: 'M5 3h14v18H5V3Zm3 5h8m-8 4h8m-8 4h5' },
  ];
  readonly dashboardLinks = computed(() => this.actions.filter(action => action.scope === 'company' ||
    (action.scope === 'all' && this.auth.accountActive()) || (action.scope === 'equipment' && this.auth.canManageEquipment()) ||
    (action.scope === 'services' && this.auth.canManageServices())));
}
