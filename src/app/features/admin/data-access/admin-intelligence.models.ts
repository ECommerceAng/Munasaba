import { ReportData, ReportRecord, ReportSource } from './admin-reports.service';

export interface IntelligenceData extends ReportData {
  events: ReportSource; reviews: ReportSource; rfqs: ReportSource; notifications: ReportSource;
}
export interface AdminAlert { id: string; title: string; detail: string; category: string; severity: 'info' | 'warning' | 'urgent'; at: string; path: string; queryParams?: { kind: 'rental'; rentalId: string } | { kind: 'order'; orderId: string }; }
export interface QualityMetric { name: string; score: number | null; samples: number; method: string; }
export interface SupplierScore { id: string; name: string; owner: string; metrics: QualityMetric[]; score: number | null; coverage: number; reviewCount: number; issues: string[]; }
export interface EventAnalysis { event: ReportRecord; eligible: boolean; planned: number | null; committed: number | null; actual: number | null; variance: number | null; bookings: ReportRecord[]; orders: ReportRecord[]; rentals: ReportRecord[]; reviews: ReportRecord[]; suppliers: SupplierScore[]; completion: number | null; issues: string[]; insights: string[]; }

export const record = (value: unknown): ReportRecord => value && typeof value === 'object' && !Array.isArray(value) ? value as ReportRecord : {};
export const rows = (value: unknown): ReportRecord[] => Array.isArray(value) ? value.filter(item => item && typeof item === 'object' && !Array.isArray(item)) : [];
export const text = (value: unknown, fallback = 'Unavailable'): string => ['string', 'number'].includes(typeof value) && String(value).trim() && !/invalid faker method/i.test(String(value)) ? String(value) : fallback;
export const id = (value: unknown): string => text(value, '');
export const status = (value: unknown): string => text(value, '').toLowerCase().trim();
export const time = (value: unknown): number => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? Date.parse(value) : NaN;
export const amount = (value: unknown): number | null => (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null;
export const rating = (value: unknown): number | null => { const n = amount(value); return n !== null && n >= 1 && n <= 5 ? n : null; };
export const excluded = (value: unknown): boolean => ['cancelled', 'canceled', 'rejected', 'refunded'].includes(status(value));
export const completed = (value: unknown): boolean => ['completed', 'delivered', 'returned'].includes(status(value));
export const bookingEnded = (row: ReportRecord, now: number): boolean => ['completed', 'cancelled', 'canceled', 'rejected'].includes(status(row['status'])) || ['pending', 'confirmed', 'approved'].includes(status(row['status'])) && Number.isFinite(time(row['bookingDate'])) && time(row['bookingDate']) < now - 86400000;
export function sourceIssues(data: IntelligenceData, keys: (keyof IntelligenceData)[]): string[] { return keys.filter(key => !data[key] || data[key]!.failed).map(key => `${key}: unavailable. Related calculations are incomplete.`); }
export function companyFor(data: IntelligenceData, row: ReportRecord): string {
  if (id(row['companyId'])) return id(row['companyId']);
  if (id(row['serviceId'])) return id(data.services.data.find(service => id(service['id']) === id(row['serviceId']))?.['companyId']);
  return '';
}
export function visibleReviews(data: IntelligenceData): ReportRecord[] {
  return data.reviews.data.filter(row => !row['parentId'] && !row['parentReviewId'] && (!row['type'] || status(row['type']) === 'review') && (!row['status'] || ['visible', 'approved', 'published'].includes(status(row['status']))));
}
export function reviewCompany(data: IntelligenceData, review: ReportRecord): string {
  if (id(review['companyId'])) return id(review['companyId']);
  const key = ['service', 'venue', 'catering'].includes(status(review['targetType'])) ? 'services' : status(review['targetType']) === 'product' ? 'products' : null;
  return key ? id(data[key].data.find(row => id(row['id']) === id(review['targetId']))?.['companyId']) : '';
}
