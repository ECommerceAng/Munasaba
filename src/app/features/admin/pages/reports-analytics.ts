import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AdminReportsService, ReportData, ReportRecord, ReportSection, inReportPeriod, reportAmount, reportText } from '../data-access/admin-reports.service';
import { downloadReportPdf } from '../data-access/admin-report-pdf';
import { partnerReport } from '../data-access/admin-partner-reports';
import { formatAdminDetail } from '../components/admin-detail-format';
import { safeDetails } from '../data-access/admin-completed-report';

@Component({ selector: 'app-reports-analytics', standalone: false, templateUrl: './reports-analytics.html', styleUrl: './reports-analytics.scss' })
export class ReportsAnalytics implements OnInit {
  private readonly api = inject(AdminReportsService);
  private readonly destroyRef = inject(DestroyRef);
  readonly data = signal<ReportData | null>(null);
  readonly loading = signal(true);
  readonly exporting = signal(false);
  readonly error = signal('');
  readonly generatedAt = signal('');
  from = '';
  to = '';
  reportView: 'platform' | 'partner' = 'platform';
  groupFilter = '';
  groupSearch = '';
  readonly groupNames = ['Transactions', 'Catalog & accounts', 'Overview'];
  get visibleReportGroups() {
    const search = this.groupSearch.trim().toLowerCase();
    return this.reportGroups.filter(group =>
      (!this.groupFilter || group.title === this.groupFilter) &&
      (!search || group.title.toLowerCase().includes(search) || group.reports.some(report => report.title.toLowerCase().includes(search))));
  }
  get reportGroups() {
    const reports = new Map(this.sections.map(report => [report.title, report]));
    return [
      { title: 'Transactions', titles: ['Sales', 'Rentals', 'Bookings'] },
      { title: 'Catalog & accounts', titles: ['Products', 'Services, venues & catering', 'Companies', 'Customers', 'Service providers'] },
      { title: 'Overview', titles: ['Platform performance'] },
    ].map(group => ({ title: group.title, reports: group.titles.flatMap(title => {
      const report = reports.get(title);
      return report ? [report] : [];
    }) })).filter(group => group.reports.length > 0);
  }
  partnerKind: 'company' | 'provider' = 'company';
  partnerId = '';
  get partners(): ReportRecord[] {
    const data = this.data();
    return this.partnerKind === 'company' ? data?.companies.data ?? [] : data?.users.data.filter(row => row['role'] === 'serviceProvider') ?? [];
  }
  partnerName(row: ReportRecord): string { return reportText(row[this.partnerKind === 'company' ? 'name' : 'fullName'] ?? row['id']); }
  get partnerSections(): ReportSection[] {
    const entity = this.partners.find(row => String(row['id']) === this.partnerId);
    return entity && this.data() && !this.invalidPeriod ? partnerReport(this.data()!, this.partnerKind, entity, this.from, this.to) : [];
  }
  async exportPartner(): Promise<void> {
    if (!this.partnerSections.length || this.exporting() || this.loading()) return;
    this.exporting.set(true); this.error.set('');
    try { await downloadReportPdf(this.partnerSections, this.period, this.generatedAt()); }
    catch { this.error.set('Partner PDF export failed. Please try again.'); }
    finally { this.exporting.set(false); }
  }
  get invalidPeriod() { return !!this.from && !!this.to && this.from > this.to; }
  ngOnInit() { this.load(); }
  load() {
    this.loading.set(true);
    this.api.load().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: data => { this.data.set(data); this.generatedAt.set(new Date().toLocaleString('en-GB')); this.loading.set(false); }, error: () => { this.error.set('Reports could not be loaded. Please try again.'); this.loading.set(false); } });
  }
  get period() { return `${this.from || 'Beginning'} to ${this.to || 'Present'} (local dates)`; }
  get sections(): ReportSection[] {
    const data = this.data();
    if (!data || this.invalidPeriod) return [];
    const records = (key: keyof ReportData) => (data[key]?.data ?? []).filter(row => inReportPeriod(row, this.from, this.to));
    const notes = (...keys: (keyof ReportData)[]) => keys.flatMap(key => {
      const missingDates = (data[key]?.data ?? []).filter(row => !Number.isFinite(Date.parse(reportText(row['createdAt'])))).length;
      return [ ...(!data[key] || data[key]!.failed ? [`${key}: unavailable; report is incomplete.`] : []), ...(missingDates ? [`${key}: ${missingDates} records have unknown dates${this.from || this.to ? ' and are excluded' : ''}.`] : []) ];
    });
    const summary = (key: keyof ReportData) => !data[key] || data[key]!.failed ? 'Unavailable' : String(records(key).length);
    const transaction = (key: 'orders' | 'rentals'): ReportSection => {
      const rows = records(key);
      const status = key === 'orders' ? 'orderStatus' : 'rentalStatus';
      const included = rows.filter(row => !['cancelled', 'canceled', 'rejected'].includes(reportText(row[status]).toLowerCase()));
      const amounts = included.map(row => reportAmount(row['totalPrice']));
      const total = amounts.reduce<number>((sum, amount) => sum + (amount ?? 0), 0);
      return { title: key === 'orders' ? 'Sales' : 'Rentals', description: `${summary(key)} transactions created in this period`, columns: ['Reference / ID', 'Status', 'Created', 'Recorded total'], rows: rows.map(row => [reportText(row[key === 'orders' ? 'orderNumber' : 'rentalNumber'] ?? row['id']), reportText(row[status]), this.date(row), this.money(row['totalPrice'])]), notes: [...notes(key), `Non-cancelled recorded value: ${data[key].failed ? 'Unavailable' : total.toFixed(2)}. ${amounts.filter(value => value === null).length} invalid amounts excluded.`, 'Values are recorded transaction totals, not recognized revenue or profit. Currency is not supplied by these records; totals assume a single platform currency.', ...(key === 'rentals' ? ['Rental totals may include security deposits and delivery fees.'] : [])] };
    };
    const companies = records('companies');
    const customers = records('users').filter(row => row['role'] === 'customer');
    return [
      { title: 'Platform performance', description: 'Records created in the selected period', columns: ['Metric', 'Count'], rows: (['users', 'companies', 'products', 'services', 'orders', 'rentals'] as const).map(key => [key === 'services' ? 'Services, venues & catering' : key.charAt(0).toUpperCase() + key.slice(1), summary(key)]), notes: notes('users', 'companies', 'products', 'services', 'orders', 'rentals') },
      transaction('orders'), transaction('rentals'),
      { title: 'Service providers', description: 'Provider accounts created in this period', columns: ['Provider / ID', 'Email', 'Current status', 'Created'], rows: records('users').filter(row => row['role'] === 'serviceProvider').map(row => [reportText(row['fullName'] ?? row['id']), reportText(row['email']), reportText(row['status']), this.date(row)]), notes: notes('users') },
      ...(['products', 'services', 'bookings'] as const).map(key => ({ title: key === 'services' ? 'Services, venues & catering' : key.charAt(0).toUpperCase() + key.slice(1), description: `${summary(key)} records created in this period`, columns: ['Reference / ID', 'Recorded details'], rows: records(key).map(row => [reportText(row['bookingNumber'] ?? row['name'] ?? row['id']), formatAdminDetail(safeDetails(row))]), notes: notes(key) })),
      { title: 'Companies', description: `${summary('companies')} company accounts created in this period`, columns: ['Company / ID', 'Business type', 'Current status', 'Created'], rows: companies.map(row => [reportText(row['name'] ?? row['id']), reportText(row['businessType']), reportText(row['status']), this.date(row)]), notes: [...notes('companies'), 'Account statuses reflect current state, not historical state at the end of the period.'] },
      { title: 'Customers', description: data.users.failed ? 'Customer data unavailable' : `${customers.length} customer accounts created in this period`, columns: ['Customer / ID', 'Email', 'Current status', 'Created'], rows: customers.map(row => [reportText(row['fullName'] ?? row['id']), reportText(row['email']), reportText(row['status']), this.date(row)]), notes: [...notes('users'), 'Only customer roles are included. Account statuses reflect current state.'] },
    ];
  }
  date(row: ReportRecord) { const date = new Date(reportText(row['createdAt'])); return Number.isFinite(date.getTime()) ? date.toLocaleDateString('en-GB') : 'Unknown'; }
  money(value: unknown) { return reportAmount(value)?.toFixed(2) ?? 'Unavailable'; }
  highlights(section: ReportSection): { label: string; value: string }[] {
    if (section.title === 'Platform performance') return section.rows.map(row => ({ label: row[0], value: row[1] }));
    const unavailable = section.notes.some(note => note.includes('unavailable;'));
    const metrics = [{ label: 'Records in period', value: unavailable ? 'Unavailable' : String(section.rows.length) }];
    if (section.title === 'Sales' || section.title === 'Rentals') {
      const value = section.notes.find(note => note.startsWith('Non-cancelled recorded value:'))?.split('. ')[0].replace('Non-cancelled recorded value: ', '') ?? 'Unavailable';
      metrics.push({ label: 'Non-cancelled recorded value', value });
      metrics.push({ label: 'Cancelled / rejected', value: unavailable ? 'Unavailable' : String(section.rows.filter(row => ['cancelled', 'canceled', 'rejected'].includes(row[1].toLowerCase())).length) });
    } else if (['Companies', 'Customers', 'Service providers'].includes(section.title)) {
      for (const status of section.title === 'Companies' ? ['approved', 'pending', 'suspended'] : ['active', 'suspended']) metrics.push({ label: status.charAt(0).toUpperCase() + status.slice(1), value: unavailable ? 'Unavailable' : String(section.rows.filter(row => row[2] === status).length) });
    } else metrics.push({ label: 'Detail', value: 'Full PDF' });
    return metrics;
  }
  async export(section?: ReportSection) {
    if (this.exporting() || this.loading() || this.invalidPeriod || !this.data()) return;
    this.exporting.set(true); this.error.set('');
    try { await downloadReportPdf(section ? [section] : this.sections, this.period, this.generatedAt()); }
    catch { this.error.set('PDF export failed. Please try again.'); }
    finally { this.exporting.set(false); }
  }
}
