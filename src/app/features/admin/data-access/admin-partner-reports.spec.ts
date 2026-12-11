import { partnerReport } from './admin-partner-reports';
import { ReportData } from './admin-reports.service';

describe('Partner reporting', () => {
  function data(): ReportData {
    const result = Object.fromEntries(['users', 'companies', 'products', 'services', 'orders', 'rentals', 'bookings'].map(key => [key, { data: [], failed: false }])) as unknown as ReportData;
    result.companies.data = [{ id: '2', ownerId: '7', createdAt: '2020-01-01' }, { id: '20', ownerId: '70' }];
    result.services.data = [{ id: '5', companyId: '2', type: 'venue', createdAt: '2026-12-01' }];
    result.orders.data = [{ id: '1', companyId: '2', createdAt: '2026-12-02', payment: { status: 'paid', token: 'secret' } }, { id: '2', companyId: '20', createdAt: '2026-12-02' }];
    result.bookings!.data = [{ id: '9', serviceId: '5', createdAt: '2026-12-03', status: 'completed' }];
    return result;
  }
  it('joins providers to exact owned company IDs and booking listing IDs', () => {
    const sections = partnerReport(data(), 'provider', { id: '7', fullName: 'Provider' }, '2026-12-01', '2026-12-31');
    expect(sections[0].rows).toContainEqual(['Orders', '1']); expect(sections[0].rows).toContainEqual(['Bookings', '1']);
    expect(sections.find(section => section.title === 'Owned companies')!.rows).toHaveLength(1);
    expect(JSON.stringify(sections)).not.toContain('secret');
  });
  it('keeps unavailable sources distinct from zero and filters activity dates', () => {
    const source = data(); source.rentals.failed = true;
    const sections = partnerReport(source, 'company', { id: '2', name: 'Company' }, '2026-12-04', '2026-12-31');
    expect(sections[0].rows).toContainEqual(['Orders', '0']); expect(sections[0].rows).toContainEqual(['Rentals', 'Unavailable']);
    expect(sections[0].notes.join(' ')).toContain('rentals: unavailable');
  });
});
