import { TestBed } from '@angular/core/testing';
import { provideRouter, RouterModule } from '@angular/router';
import { SharedModule } from '@shared/shared-module';
import { of } from 'rxjs';
import { AdminDashboard } from './admin-dashboard';
import { AdminDashboardService, DashboardData } from '../data-access/admin-dashboard.service';

describe('Admin dashboard charts', () => {
  let data: DashboardData;
  beforeEach(async () => {
    data = {
      users: { data: [], failed: false }, companies: { data: [], failed: false }, products: { data: [], failed: false }, services: { data: [], failed: false },
      orders: { data: [{ id: '1', createdAt: '2026-12-10T10:00:00', orderStatus: 'confirmed' }, { id: '2', createdAt: '2026-07-01T00:00:00' }, { id: '3', createdAt: 'bad' }], failed: false },
      rentals: { data: [{ id: '4', createdAt: '2026-12-09T10:00:00' }], failed: false },
    };
    await TestBed.configureTestingModule({ declarations: [AdminDashboard], imports: [SharedModule, RouterModule], providers: [provideRouter([]), { provide: AdminDashboardService, useValue: { load: () => of(data) } }] }).compileComponents();
  });
  function create() { const fixture = TestBed.createComponent(AdminDashboard); fixture.detectChanges(); fixture.componentInstance.updatedAt.set(new Date(2026, 11, 10)); fixture.detectChanges(); return fixture; }
  it('aggregates real record dates by day for the selected month without including invalid dates', () => {
    const page = create().componentInstance;
    expect(page.activityChart).toHaveLength(31);
    expect(page.activityChart[0].orders).toBe(0);
    expect(page.activityChart[9].orders).toBe(1); expect(page.activityChart[8].rentals).toBe(1);
    page.changeMonth('2026-07'); expect(page.activityChart[0].orders).toBe(1);
    page.changeMonth('2028-02'); expect(page.activityChart).toHaveLength(29);
    expect(page.undatedTransactions).toBe(1);
  });
  it('distinguishes unavailable sources from zero activity', () => {
    data.rentals = { data: [], failed: true };
    const page = create().componentInstance;
    expect(page.activityChart.every(month => month.rentals === null)).toBe(true);
    expect(page.activityChart[1].orders).toBe(0);
    expect(page.cards.find(card => card.key === 'rentals')!.value).toBeNull();
  });
  it('shows the last seven local calendar days including today across month boundaries', () => {
    const page = create().componentInstance;
    page.activityPeriod.set('week');
    expect(page.activityChart).toHaveLength(7);
    expect(page.activityChart[0].fullLabel).toBe('4 December 2026');
    expect(page.activityChart[6].orders).toBe(1); expect(page.activityChart[5].rentals).toBe(1);
    page.updatedAt.set(new Date(2027, 0, 2));
    expect(page.activityChart[0].fullLabel).toBe('27 December 2026');
    expect(page.activityChart[6].fullLabel).toBe('2 January 2027');
    page.activityPeriod.set('month'); expect(page.activityChart).toHaveLength(31);
  });
  it('renders native summary links with distinct purchase and rental filters', () => {
    const fixture = create();
    const links = Array.from(fixture.nativeElement.querySelectorAll('.stat')) as HTMLAnchorElement[];
    expect(links).toHaveLength(6);
    expect(links[0].getAttribute('href')).toBe('/admin/users');
    expect(links[4].getAttribute('href')).toBe('/admin/transactions?kind=order');
    expect(links[5].getAttribute('href')).toBe('/admin/transactions?kind=rental');
    expect(fixture.nativeElement.querySelectorAll('.month[role="listitem"]')).toHaveLength(31);
  });
});
