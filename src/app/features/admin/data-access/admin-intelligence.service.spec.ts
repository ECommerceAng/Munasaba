import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AuthService } from '@core/auth/auth.service';
import { of, Subject } from 'rxjs';
import { AdminReportsService } from './admin-reports.service';
import { AdminIntelligenceService } from './admin-intelligence.service';
import { IntelligenceData } from './admin-intelligence.models';
import { environment } from '../../../../environments/environment';

describe('Admin-only intelligence monitoring', () => {
  let service: AdminIntelligenceService;
  let actor: { id: string; firebaseUid: string };
  let data: IntelligenceData;
  let auth: { ready: Promise<void>; requireAccount: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    data = Object.fromEntries(['users', 'companies', 'products', 'services', 'orders', 'rentals', 'bookings', 'events', 'reviews', 'rfqs', 'notifications'].map(key => [key, { data: [], failed: false }])) as unknown as IntelligenceData;
    actor = { id: 'admin-1', firebaseUid: 'firebase-admin-1' };
    auth = { ready: Promise.resolve(), requireAccount: vi.fn(() => actor) };
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: AuthService, useValue: auth }, { provide: AdminReportsService, useValue: { load: () => of(data) } }] });
    service = TestBed.inject(AdminIntelligenceService);
    localStorage.clear();
  });
  afterEach(() => { service.stop(); vi.useRealTimers(); vi.restoreAllMocks(); });
  const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
  it('polls once per 30 seconds without duplicate subscriptions and cleans up when leaving admin', async () => {
    vi.useFakeTimers(); Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    const load = vi.spyOn(service, 'load').mockReturnValue(of(data));
    service.start(); service.start(); await flush(); expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(30000); expect(load).toHaveBeenCalledTimes(2);
    service.stop(); await vi.advanceTimersByTimeAsync(30000); expect(load).toHaveBeenCalledTimes(2); expect(service.data()).toBeNull();
  });
  it('does not overlap in-flight loads or poll while the tab is hidden', async () => {
    vi.useFakeTimers(); Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    const pending = new Subject<IntelligenceData>(); const load = vi.spyOn(service, 'load').mockReturnValue(pending);
    service.start(); await flush(); await vi.advanceTimersByTimeAsync(30000); expect(load).toHaveBeenCalledTimes(1);
    pending.next(data); pending.complete(); Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    await vi.advanceTimersByTimeAsync(30000); expect(load).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  });
  it('persists read status per admin and detects schedule changes only after a baseline', async () => {
    const next = structuredClone(data);
    data.events.data = [{ id: 'e', startDate: '2026-12-15', name: 'Event' }];
    next.events.data = [{ id: 'e', startDate: '2026-12-16', name: 'Event' }];
    vi.spyOn(service, 'load').mockReturnValueOnce(of(data)).mockReturnValue(of(next));
    service.start(); await flush(); expect(service.alerts().some(alert => alert.category === 'schedule')).toBe(false);
    service.refresh(); await flush(); const alert = service.alerts().find(alert => alert.category === 'schedule')!;
    expect(alert).toBeDefined(); service.markRead(alert.id); expect(service.unreadCount()).toBe(0);
    expect(localStorage.getItem('munasaba-admin-monitor:firebase-admin-1')).toContain(alert.id);
    actor = { id: 'admin-2', firebaseUid: 'firebase-admin-2' }; service.refresh(); await flush(); expect(service.readIds()).toEqual([]);
  });
  it('blocks non-admin sessions before making any data request', async () => {
    auth.requireAccount.mockImplementation(() => { throw new Error('Not an admin'); });
    const load = vi.spyOn(service, 'load'); service.start(); await flush();
    expect(load).not.toHaveBeenCalled(); expect(service.data()).toBeNull(); expect(service.error()).toContain('active admin session');
  });
  it('preserves other sources when a new endpoint fails and never writes operational data', () => {
    let result: IntelligenceData | undefined;
    service.load().subscribe(value => result = value);
    const http = TestBed.inject(HttpTestingController), api = environment.api;
    http.expectOne(`${api.eventPlanning}/events`).flush([]);
    http.expectOne(`${api.marketplace}/reviews`).flush([], { status: 503, statusText: 'Unavailable' });
    http.expectOne(`${api.checkout}/rfqs`).flush([]); http.expectOne(`${api.admin}/notifications`).flush([]);
    expect(result?.reviews.failed).toBe(true); expect(result?.events.failed).toBe(false);
    http.expectNone(request => request.method !== 'GET'); http.verify();
  });
});
