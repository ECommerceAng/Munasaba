import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { AuthService } from '@core/auth/auth.service';
import { Subscription, catchError, forkJoin, from, map, of, switchMap, timeout } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { AdminReportsService, ReportRecord, ReportSource } from './admin-reports.service';
import { AdminAlert, IntelligenceData, id, sourceIssues } from './admin-intelligence.models';
import { buildAlerts, scheduleSignatures } from './admin-alerts';

/** Admin-session monitoring only. Existing customer/supplier notifications are untouched. */
@Injectable({ providedIn: 'root' })
export class AdminIntelligenceService {
  private readonly http = inject(HttpClient);
  private readonly reports = inject(AdminReportsService);
  private readonly auth = inject(AuthService);
  readonly data = signal<IntelligenceData | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly updatedAt = signal<Date | null>(null);
  readonly readIds = signal<string[]>([]);
  private readonly changes = signal<AdminAlert[]>([]);
  private readonly adminId = signal('');
  private signatures = new Map<string, { signature: string; title: string; path: string }>();
  private storageKey = '';
  private running = false;
  private timer?: ReturnType<typeof setInterval>;
  private request?: Subscription;
  private readonly visibility = () => { if (!document.hidden) this.refresh(); };
  readonly alerts = computed(() => {
    const data = this.data();
    const current = data ? buildAlerts(data, this.adminId(), this.updatedAt()?.getTime()) : [];
    return [...this.changes(), ...current].filter((alert, index, all) => all.findIndex(item => item.id === alert.id) === index);
  });
  readonly unreadCount = computed(() => this.alerts().filter(alert => !this.readIds().includes(alert.id)).length);
  readonly failedSources = computed(() => this.data() ? sourceIssues(this.data()!, ['users', 'companies', 'products', 'services', 'orders', 'rentals', 'bookings', 'events', 'reviews', 'rfqs', 'notifications']) : []);

  private source(url: string) {
    return this.http.get<unknown>(url).pipe(timeout(20000), map(value => {
      if (!Array.isArray(value) || value.some(row => !row || typeof row !== 'object' || Array.isArray(row))) throw new Error('Invalid source');
      return { data: value as ReportRecord[], failed: false };
    }), catchError(() => of({ data: [], failed: true } as ReportSource)));
  }
  load() {
    const api = environment.api;
    return forkJoin({ base: this.reports.load(), events: this.source(`${api.eventPlanning}/events`), reviews: this.source(`${api.marketplace}/reviews`), rfqs: this.source(`${api.checkout}/rfqs`), notifications: this.source(`${api.admin}/notifications`) }).pipe(map(({ base, ...extra }) => ({ ...base, ...extra } as IntelligenceData)));
  }
  start(): void {
    if (this.running) return;
    this.running = true; this.refresh();
    this.timer = setInterval(() => { if (!document.hidden) this.refresh(); }, 30000);
    document.addEventListener('visibilitychange', this.visibility);
  }
  stop(): void {
    this.running = false; if (this.timer) clearInterval(this.timer);
    this.request?.unsubscribe(); document.removeEventListener('visibilitychange', this.visibility);
    this.loading.set(false); this.data.set(null); this.updatedAt.set(null); this.changes.set([]); this.signatures.clear(); this.storageKey = ''; this.readIds.set([]);
  }
  refresh(): void {
    if (!this.running || this.loading()) return;
    this.loading.set(true); this.error.set('');
    this.request = from(this.auth.ready).pipe(switchMap(() => {
      const actor = this.auth.requireAccount(['admin']);
      const key = `munasaba-admin-monitor:${actor.firebaseUid}`;
      this.adminId.set(actor.id);
      if (this.storageKey !== key) {
        this.data.set(null); this.changes.set([]); this.signatures.clear(); this.storageKey = key;
        try { const stored = JSON.parse(localStorage.getItem(key) ?? '{}'); this.readIds.set(Array.isArray(stored.read) ? stored.read.filter((value: unknown) => typeof value === 'string').slice(-1000) : []); } catch { this.readIds.set([]); }
      }
      return this.load().pipe(map(data => {
        if (this.auth.requireAccount(['admin']).firebaseUid !== actor.firebaseUid) throw new Error('Administrator session changed.');
        return data;
      }));
    })).subscribe({ next: data => {
      const signatures = scheduleSignatures(data);
      const updates: AdminAlert[] = [];
      for (const [key, entry] of signatures) {
        const previous = this.signatures.get(key);
        if (previous && entry.signature !== previous.signature) updates.push({ id: `schedule:${key}:${entry.signature}`, title: `Schedule changed: ${entry.title}`, detail: 'The recorded date, time or event schedule changed since the previous successful refresh.', category: 'schedule', severity: 'warning', at: new Date().toISOString(), path: entry.path });
        this.signatures.set(key, entry);
      }
      this.changes.update(alerts => [...updates, ...alerts].slice(0, 100));
      this.data.set(data); this.updatedAt.set(new Date()); this.loading.set(false);
    }, error: () => {
      this.loading.set(false); this.error.set('Monitoring could not refresh. Check your active admin session and connection.');
      try { if (this.auth.requireAccount(['admin']).id !== this.adminId()) throw new Error('Session changed'); } catch { this.data.set(null); this.changes.set([]); this.readIds.set([]); }
    } });
  }
  markRead(alertId: string): void {
    if (!this.alerts().some(alert => alert.id === alertId)) return;
    this.saveRead([...this.readIds(), alertId]);
  }
  markAllRead(): void { this.saveRead([...this.readIds(), ...this.alerts().map(alert => alert.id)]); }
  private saveRead(values: string[]): void {
    const actor = this.auth.requireAccount(['admin']);
    if (this.storageKey !== `munasaba-admin-monitor:${actor.firebaseUid}`) return;
    const read = [...new Set(values)].slice(-1000); this.readIds.set(read);
    try { localStorage.setItem(this.storageKey, JSON.stringify({ read })); } catch { /* Session remains functional without local persistence. */ }
  }
}
