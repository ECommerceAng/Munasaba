import { formatAdminDetail } from '../components/admin-detail-format';
import { ReportSection } from './admin-reports.service';

export function isCompleted(status: string): boolean { return ['completed', 'returned', 'cancelled', 'canceled'].includes(status.trim().toLowerCase()); }

export function safeDetails(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(safeDetails);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([key]) => !/password|secret|token|cvv|cardnumber/i.test(key)).map(([key, item]) => [key, safeDetails(item)]));
  return value;
}

/** Complete snapshot of the fetched transaction, including items, payment and history. */
export function completedReport(title: string, status: string, record: Record<string, unknown>): ReportSection[] {
  if (!isCompleted(status)) throw new Error('Reports are available only for finalized records.');
  const label = (key: string) => key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ').replace(/^./, char => char.toUpperCase());
  const safe = safeDetails(record) as Record<string, unknown>;
  const fields = Object.entries(safe).filter(([, value]) => !value || typeof value !== 'object');
  const sections: ReportSection[] = [{ title, description: 'Finalized record - full platform snapshot', columns: ['Field', 'Value'], rows: fields.map(([key, value]) => [label(key), formatAdminDetail(value)]), notes: ['Only information supplied by the platform is included. Missing information is marked Not provided. Amounts retain the currency recorded by the source; no currency is inferred.'] }];
  for (const [key, value] of Object.entries(safe)) {
    if (!value || typeof value !== 'object') continue;
    sections.push({ title: label(key), description: title, columns: ['Field / entry', 'Details'], rows: Array.isArray(value) ? value.map((entry, index) => [String(index + 1), formatAdminDetail(entry)]) : Object.entries(value).map(([field, entry]) => [label(field), formatAdminDetail(entry)]), notes: [] });
  }
  return sections;
}
