import { completedReport, isCompleted } from './admin-completed-report';

describe('Completed transaction reports', () => {
  it('allows only completed records, not active or delivered', () => {
    for (const status of ['completed', 'returned', 'cancelled', 'canceled']) expect(isCompleted(status)).toBe(true);
    for (const status of ['pending', 'delivered']) expect(() => completedReport('Report', status, {})).toThrow('only for finalized');
  });
  it('includes complete source fields, items, payment, package and history without credential values', () => {
    const sections = completedReport('Booking 1', 'completed', { id: '1', status: 'completed', totalPrice: 120, items: [{ productName: 'Chair', quantity: 2 }], payment: { status: 'paid', token: 'secret-credential' }, packageSnapshot: { name: 'Standard' }, statusHistory: [{ status: 'completed', at: '2026-12-10' }], password: 'do-not-export' });
    const text = JSON.stringify(sections);
    for (const expected of ['120', 'Chair', 'paid', 'Standard', '2026-12-10']) expect(text).toContain(expected);
    expect(text).not.toContain('secret-credential'); expect(text).not.toContain('do-not-export');
  });
});
