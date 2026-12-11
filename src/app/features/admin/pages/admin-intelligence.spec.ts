import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule, provideRouter } from '@angular/router';
import { SharedModule } from '@shared/shared-module';
import { AdminIntelligence } from './admin-intelligence';
import { AdminIntelligenceService } from '../data-access/admin-intelligence.service';
import { AdminAlert, IntelligenceData } from '../data-access/admin-intelligence.models';

describe('Admin intelligence pages', () => {
  let data: IntelligenceData;
  let monitoring: { data: ReturnType<typeof signal<IntelligenceData | null>>; loading: ReturnType<typeof signal<boolean>>; error: ReturnType<typeof signal<string>>; updatedAt: ReturnType<typeof signal<Date | null>>; readIds: ReturnType<typeof signal<string[]>>; alerts: ReturnType<typeof signal<AdminAlert[]>>; unreadCount: ReturnType<typeof signal<number>>; failedSources: ReturnType<typeof signal<string[]>>; refresh: ReturnType<typeof vi.fn>; markRead: ReturnType<typeof vi.fn>; markAllRead: ReturnType<typeof vi.fn> };
  beforeEach(async () => {
    data = Object.fromEntries(['users', 'companies', 'products', 'services', 'orders', 'rentals', 'bookings', 'events', 'reviews', 'rfqs', 'notifications'].map(key => [key, { data: [], failed: false }])) as unknown as IntelligenceData;
    monitoring = { data: signal(data), loading: signal(false), error: signal(''), updatedAt: signal(new Date('2026-12-10')), readIds: signal([]), alerts: signal([]), unreadCount: signal(0), failedSources: signal([]), refresh: vi.fn(), markRead: vi.fn(), markAllRead: vi.fn() };
    await TestBed.configureTestingModule({ declarations: [AdminIntelligence], imports: [SharedModule, FormsModule, RouterModule], providers: [provideRouter([]), { provide: AdminIntelligenceService, useValue: monitoring }, { provide: ActivatedRoute, useValue: { snapshot: { data: { insight: 'alerts' } } } }] }).compileComponents();
  });
  function create(view: string) {
    TestBed.overrideProvider(ActivatedRoute, { useValue: { snapshot: { data: { insight: view } } } });
    const fixture = TestBed.createComponent(AdminIntelligence); fixture.detectChanges(); return fixture;
  }
  it('renders admin alerts with safe escaped text and read controls', () => {
    monitoring.alerts.set([{ id: 'a', title: '<script>test</script>', detail: 'Payment due', category: 'payment', severity: 'urgent', at: '', path: '/admin/transactions' }]);
    const fixture = create('alerts');
    expect(fixture.nativeElement.querySelector('script')).toBeNull(); expect(fixture.nativeElement.textContent).toContain('<script>test</script>');
    expect(fixture.nativeElement.textContent).toContain('Time unavailable');
    fixture.componentInstance.markRead(monitoring.alerts()[0]); expect(monitoring.markRead).toHaveBeenCalledWith('a');
  });
  it('renders supplier evidence as unavailable rather than a fake perfect score', () => {
    data.companies.data = [{ id: '1', name: 'Company' }];
    const fixture = create('quality'); fixture.componentInstance.open('1'); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Unavailable'); expect(fixture.nativeElement.querySelectorAll('.evidence')).toHaveLength(7);
  });
  it('keeps post-event reports unavailable for future events and provides compact previews', () => {
    data.events.data = [{ id: 'e', name: 'Future event', status: 'confirmed', endDate: '2027-01-01' }];
    const fixture = create('events'); const page = fixture.componentInstance;
    expect(page.filteredEvents()).toHaveLength(1);
    page.eventFilter.set('ended'); expect(page.filteredEvents()).toHaveLength(0);
    page.eventFilter.set('not-ended'); expect(page.filteredEvents()).toHaveLength(1);
    page.open('e'); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Analysis is a preview');
    expect(Array.from(fixture.nativeElement.querySelectorAll('button')).some((button: unknown) => (button as HTMLButtonElement).textContent?.includes('Download full post-event PDF'))).toBe(false);
  });
});
