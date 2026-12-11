import { Component, ElementRef, ViewChild, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AdminIntelligenceService } from '../data-access/admin-intelligence.service';
import { AdminAlert, id, status, text } from '../data-access/admin-intelligence.models';
import { supplierScores } from '../data-access/admin-quality';
import { analyzeEvent, eventReport, qualityReport } from '../data-access/admin-event-analysis';
import { downloadReportPdf } from '../data-access/admin-report-pdf';
import { formatAdminDetail } from '../components/admin-detail-format';

@Component({ selector: 'app-admin-intelligence', standalone: false, templateUrl: './admin-intelligence.html', styleUrl: './admin-intelligence.scss' })
export class AdminIntelligence {
  @ViewChild('detailDialog') private dialog?: ElementRef<HTMLDialogElement>;
  readonly monitoring = inject(AdminIntelligenceService);
  readonly view = inject(ActivatedRoute).snapshot.data['insight'] as 'alerts' | 'quality' | 'events';
  readonly query = signal('');
  
  readonly selectedId = signal('');
  readonly exporting = signal(false);
  readonly exportError = signal('');
  readonly page = signal(1);
  readonly eventFilter = signal<'all' | 'ended' | 'not-ended'>('all');
  readonly text = text;
  readonly details = formatAdminDetail;
  readonly scores = computed(() => this.monitoring.data() ? supplierScores(this.monitoring.data()!, this.monitoring.updatedAt()?.getTime()) : []);
  readonly filteredScores = computed(() => this.scores().filter(score => [score.name, score.owner, score.id].join(' ').toLowerCase().includes(this.query().toLowerCase())).sort((a, b) => (b.score ?? -1) - (a.score ?? -1)));
  readonly analyses = computed(() => {
    const data = this.monitoring.data(); return data ? data.events.data.filter(event => id(event['id'])).map(event => analyzeEvent(data, event, this.scores(), this.monitoring.updatedAt()?.getTime())) : [];
  });
  readonly filteredEvents = computed(() => {
    const filter = this.eventFilter();
    const query = this.query().trim().toLowerCase();
    return this.analyses().filter(({ event, eligible }) =>
      (filter === 'all' || eligible === (filter === 'ended')) &&
      [text(event['name']), id(event['id']), status(event['status'])].join(' ').toLowerCase().includes(query));
  });
  readonly filteredAlerts = computed(() => [...this.monitoring.alerts()].sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0)));
  readonly eventSummary = computed(() => ({
    ready: this.analyses().filter(analysis => analysis.eligible).length,
    flagged: this.analyses().filter(analysis => analysis.issues.length > 0).length,
  }));
  readonly total = computed(() => this.view === 'alerts' ? this.filteredAlerts().length : this.view === 'quality' ? this.filteredScores().length : this.filteredEvents().length);
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.total() / 12)));
  readonly currentPage = computed(() => Math.min(this.page(), this.pageCount()));
  readonly selectedScore = computed(() => this.scores().find(score => score.id === this.selectedId()));
  readonly selectedEvent = computed(() => this.analyses().find(analysis => id(analysis.event['id']) === this.selectedId()));
  get title() { return this.view === 'alerts' ? 'Notifications' : this.view === 'quality' ? 'Supplier performance & quality' : 'Post-event analytics'; }
  search(value: string): void { this.query.set(value); this.page.set(1); }
  visible<T>(entries: T[]): T[] { return entries.slice((this.currentPage() - 1) * 12, this.currentPage() * 12); }
  isRead(alert: AdminAlert): boolean { return this.monitoring.readIds().includes(alert.id); }
  markRead(alert?: AdminAlert): void {
    try { if (alert) this.monitoring.markRead(alert.id); else this.monitoring.markAllRead(); }
    catch { this.monitoring.error.set('Sign in again with an active administrator account.'); }
  }
  open(value: string): void { this.selectedId.set(value); this.exportError.set(''); if (!this.dialog?.nativeElement.open) this.dialog?.nativeElement.showModal?.(); }
  close(): void { this.dialog?.nativeElement.close?.(); this.selectedId.set(''); this.exportError.set(''); }
  score(value: number | null | undefined): string { return value === null || value === undefined ? 'Unavailable' : `${value.toFixed(1)}%`; }
  money(value: number | null): string { return value === null ? 'Unavailable' : value.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  eventDate(value: unknown): string {
    const date = text(value).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Date unavailable';
    const parsed = new Date(`${date}T12:00:00Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date
      ? parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
      : 'Date unavailable';
  }
  async download(): Promise<void> {
    if (this.exporting()) return;
    const supplier = this.selectedScore(), event = this.selectedEvent();
    const sections = this.view === 'quality' && supplier ? qualityReport(supplier) : this.view === 'events' && event?.eligible ? eventReport(event) : [];
    if (!sections.length) return;
    this.exporting.set(true); this.exportError.set('');
    try { await downloadReportPdf(sections, 'Current platform snapshot', this.monitoring.updatedAt()?.toLocaleString('en-GB') ?? 'Unavailable'); }
    catch { this.exportError.set('The PDF could not be generated. Please try again.'); }
    finally { this.exporting.set(false); }
  }
}
