import '@angular/compiler';
import { describe, it, expect, vi } from 'vitest';
import { inReportPeriod, reportAmount } from './admin-reports.service';
import { downloadReportPdf } from './admin-report-pdf';
import { DestroyRef, Injector } from '@angular/core';
import { AdminReportsService, ReportData } from './admin-reports.service';
import { ReportsAnalytics } from '../pages/reports-analytics';

describe('Admin reports', () => {
  it('summarizes source records, excludes cancellations from value and exports complete details', () => {
    const injector = Injector.create({ providers: [ReportsAnalytics, { provide: AdminReportsService, useValue: {} }, { provide: DestroyRef, useValue: { onDestroy: vi.fn() } }] });
    const page = injector.get(ReportsAnalytics);
    const data = Object.fromEntries(['users', 'companies', 'products', 'services', 'orders', 'rentals'].map(key => [key, { data: [], failed: false }])) as unknown as ReportData;
    data.orders.data = [
      { id: 'a', totalPrice: 45.75, orderStatus: 'confirmed', createdAt: '2026-12-01' },
      { id: 'b', totalPrice: 20, orderStatus: 'cancelled', createdAt: '2026-12-01' },
      { id: 'c', totalPrice: 'bad', orderStatus: 'pending', createdAt: '2026-12-01' },
    ];
    data.users.data = [{ id: '1', role: 'customer' }, { id: '2', role: 'admin' }];
    data.rentals.failed = true;
    page.data.set(data);
    const sales = page.sections.find(section => section.title === 'Sales')!;
    expect(sales.rows).toHaveLength(3);
    expect(sales.notes.join(' ')).toContain('45.75. 1 invalid amounts excluded');
    expect(page.highlights(sales)[1].value).toBe('45.75');
    expect(page.sections.find(section => section.title === 'Customers')!.rows).toHaveLength(1);
    expect(page.highlights(page.sections.find(section => section.title === 'Rentals')!)[0].value).toBe('Unavailable');
    page.from = '2026-12-02'; expect(page.sections.find(section => section.title === 'Sales')!.rows).toHaveLength(0);
    page.to = '2026-12-01'; expect(page.sections).toEqual([]);
  });
  it('includes both local boundary dates and excludes invalid dates when filtering', () => {
    expect(inReportPeriod({ createdAt: '2026-12-01T00:00:00' }, '2026-12-01', '2026-12-01')).toBe(true);
    expect(inReportPeriod({ createdAt: '2026-12-01T23:59:59' }, '2026-12-01', '2026-12-01')).toBe(true);
    expect(inReportPeriod({ createdAt: '2026-12-02T00:00:00' }, '', '2026-12-01')).toBe(false);
    expect(inReportPeriod({ createdAt: 'invalid' }, '2026-12-01', '')).toBe(false);
    expect(inReportPeriod({ createdAt: 'invalid' }, '', '')).toBe(true);
  });
  it('does not turn absent, malformed or negative monetary values into zero', () => {
    for (const value of [null, undefined, '', '100', -10, NaN, Infinity]) expect(reportAmount(value)).toBeNull();
    expect(reportAmount(0)).toBe(0); expect(reportAmount(123.45)).toBe(123.45);
  });
});
