import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { AccountModule } from '../account-module';
import { AccountActivityPage } from './account-activity';
import { AccountActivityService } from '@core/api/account-activity.service';
import { ContactMessagesService } from '@core/api/contact-messages.service';
import { RentalService } from '../../rentals/data-access/rental.service';

describe('Notification card navigation', () => {
  let markRead: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    markRead = vi.fn();
    TestBed.configureTestingModule({ imports: [AccountModule], providers: [
      provideRouter([
        { path: 'test-notifications', component: AccountActivityPage, data: { view: 'notifications' } },
        { path: 'test-target', component: AccountActivityPage, data: { view: 'contracts' } },
      ]),
      { provide: AccountActivityService, useValue: { unreadCount: signal(1), markRead, refresh: async () => [
        { id: 'order-a', title: 'Round Table', status: 'confirmed', date: '2026-12-12T12:00:00Z', path: '/test-target', read: false },
        { id: 'booking-b', title: 'Wedding dinner', status: 'completed', date: '2026-12-11T12:00:00Z', path: '/test-target', read: true },
      ] } },
      { provide: ContactMessagesService, useValue: {} },
      { provide: RentalService, useValue: { listRentals: () => of([]) } },
    ] });
  });
  it('opens the linked update and marks it read through the card link', async () => {
    const harness = await RouterTestingHarness.create('/test-notifications');
    await harness.fixture.whenStable();
    const link = harness.routeNativeElement!.querySelector<HTMLAnchorElement>('.notification-open')!;
    expect(link.getAttribute('href')).toBe('/test-target');
    link.click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/test-target');
    expect(markRead).toHaveBeenCalledWith(['order-a']);
  });
  it('keeps mark-as-read separate from navigation and updates the unread filter', async () => {
    const harness = await RouterTestingHarness.create('/test-notifications');
    await harness.fixture.whenStable();
    const root = harness.routeNativeElement!;
    root.querySelectorAll<HTMLButtonElement>('.notification-filters button')[1].click();
    harness.detectChanges();
    expect(root.querySelectorAll('.notification-row')).toHaveLength(1);
    root.querySelector<HTMLButtonElement>('.notification-mark-read')!.click();
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/test-notifications');
    expect(markRead).toHaveBeenCalledWith(['order-a']);
    expect(root.querySelectorAll('.notification-row')).toHaveLength(0);
    expect(root.textContent).toContain('You are all caught up.');
  });
});
