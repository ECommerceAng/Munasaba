import { ReportData, ReportRecord, ReportSection, inReportPeriod, reportText } from './admin-reports.service';
import { formatAdminDetail } from '../components/admin-detail-format';
import { safeDetails } from './admin-completed-report';

const id = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value) : '';
export function partnerReport(data: ReportData, kind: 'company' | 'provider', entity: ReportRecord, from: string, to: string): ReportSection[] {
  const entityId = id(entity['id']);
  if (!entityId) return [];
  const companyIds = new Set(kind === 'company' ? [entityId] : data.companies.data.filter(row => id(row['ownerId']) === entityId).map(row => id(row['id'])).filter(Boolean));
  const allListings = data.services.data.filter(row => companyIds.has(id(row['companyId'])) || (kind === 'provider' && id(row['providerId']) === entityId));
  const listingIds = new Set(allListings.map(row => id(row['id'])).filter(Boolean));
  const sources = ['products', 'services', 'orders', 'rentals', 'bookings'] as const;
  const filtered = sources.map(key => ({ key, failed: !data[key] || data[key]!.failed, rows: (data[key]?.data ?? []).filter(row =>
    (companyIds.has(id(row['companyId'])) || (key === 'services' && kind === 'provider' && id(row['providerId']) === entityId) || (key === 'bookings' && listingIds.has(id(row['serviceId'])))) && inReportPeriod(row, from, to)) }));
  const warnings = [ ...(data.companies.failed ? ['Company relationships unavailable; this report may be incomplete.'] : []), ...(data.services.failed ? ['Service relationships unavailable; bookings may be incomplete.'] : []), ...filtered.filter(source => source.failed).map(source => `${source.key}: unavailable; report is incomplete.`) ];
  const name = reportText(entity[kind === 'company' ? 'name' : 'fullName'] ?? entity['id']);
  const summary: ReportSection = { title: `${kind === 'company' ? 'Company' : 'Service provider'}: ${name}`, description: 'Partner activity in the selected period', columns: ['Metric', 'Value'], rows: [ ['Current account status', reportText(entity['status'])], ['Linked companies', data.companies.failed ? 'Unavailable' : String(companyIds.size)], ...filtered.map(source => [source.key.charAt(0).toUpperCase() + source.key.slice(1), source.failed ? 'Unavailable' : String(source.rows.length)]) ], notes: [...warnings, 'Profile and ownership are current snapshots. Activity is filtered by creation date, not completion date. Missing or unlinked records are not attributed to this partner. Monetary values are source amounts, not profit; rental totals may contain deposits.'] };
  const details = (title: string, records: ReportRecord[]): ReportSection => ({ title, description: name, columns: ['Reference / ID', 'Recorded details'], rows: records.map(row => [reportText(row['orderNumber'] ?? row['rentalNumber'] ?? row['bookingNumber'] ?? row['name'] ?? row['id']), formatAdminDetail(safeDetails(row))]), notes: [] });
  return [summary, details('Partner profile', [entity]), ...(kind === 'provider' ? [details('Owned companies', data.companies.data.filter(row => companyIds.has(id(row['id']))))] : []), ...filtered.map(source => ({ ...details(source.key.charAt(0).toUpperCase() + source.key.slice(1), source.rows), notes: source.failed ? ['Source unavailable; no records could be verified.'] : [] }))];
}
