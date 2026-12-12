import { analyzeEvent, eventReport } from './admin-event-analysis';
import { buildAlerts, scheduleSignatures } from './admin-alerts';
import { IntelligenceData } from './admin-intelligence.models';
import { supplierScores } from './admin-quality';

export function insightFixture(): IntelligenceData {
  return Object.fromEntries(['users', 'companies', 'products', 'services', 'orders', 'rentals', 'bookings', 'events', 'reviews', 'rfqs', 'notifications'].map(key => [key, { data: [], failed: false }])) as unknown as IntelligenceData;
}
describe('Admin intelligence calculations', () => {
  it('identifies cancelled and rejected records individually and includes payment-only refunds', () => {
    const data = insightFixture();
    data.orders.data = [{ id: 'o1', orderNumber: 'ORD-1', eventId: 'e', orderStatus: 'cancelled', cancellationReason: 'Customer request', items: [{ productName: 'Round Table', quantity: 5 }] }, { id: 'o2', orderNumber: 'ORD-2', eventId: 'e', orderStatus: 'delivered', payment: { status: 'refunded' }, items: [{ productName: 'Chair', quantity: 10 }] }];
    data.services.data = [{ id: 's1', name: 'Wedding Hall' }];
    data.bookings!.data = [{ id: 'b1', bookingNumber: 'BK-1', eventId: 'e', serviceId: 's1', status: 'rejected' }];
    const issues = analyzeEvent(data, { id: 'e', budget: 100 }, []).issues;
    expect(issues).toContain('Order ORD-1\nItems: Round Table × 5\nStatus: cancelled\nRecorded reason: Customer request');
    expect(issues.some(issue => issue.includes('ORD-2') && issue.includes('Payment: refunded'))).toBe(true);
    expect(issues.some(issue => issue.includes('BK-1') && issue.includes('Wedding Hall') && issue.includes('Status: rejected'))).toBe(true);
  });
  it('identifies late rental items and unfinished tasks instead of reporting aggregate counts', () => {
    const data = insightFixture();
    data.rentals.data = [{ id: 'r1', rentalNumber: 'RENT-1', eventId: 'e', rentalStatus: 'returned', endDate: '2026-12-01', actualReturnDate: '2026-12-03', items: [{ productName: 'Speaker', quantity: 2 }] }];
    const issues = analyzeEvent(data, { id: 'e', budget: 100, tasks: [{ id: 't1', title: 'Confirm catering', done: false }] }, []).issues;
    expect(issues.some(issue => issue.includes('RENT-1') && issue.includes('Speaker × 2') && issue.includes('Actual return: 2026-12-03'))).toBe(true);
    expect(issues.some(issue => issue.includes('Unfinished task: Confirm catering'))).toBe(true);
  });
  const now = new Date('2026-12-10T12:00:00Z').getTime();
  it('creates confirmations, explicit payment deadlines, delivery/return and event reminders', () => {
    const data = insightFixture();
    data.bookings!.data = [{ id: '1', status: 'confirmed', bookingNumber: 'B1', bookingDate: '2026-12-12', payment: { status: 'pending', dueDate: '2026-12-09' } }];
    data.rentals.data = [{ id: '2', rentalNumber: 'R2', rentalStatus: 'approved', startDate: '2026-12-11', endDate: '2026-12-14' }];
    data.events.data = [{ id: '3', name: 'Event', status: 'confirmed', startDate: '2026-12-13', schedule: [{ id: 'a', title: 'Setup', startTime: '10:00' }] }];
    const alerts = buildAlerts(data, 'admin', now);
    for (const category of ['confirmation', 'payment', 'delivery', 'return', 'booking', 'milestone']) expect(alerts.some(alert => alert.category === category)).toBe(true);
    expect(alerts.find(alert => alert.category === 'payment')!.severity).toBe('urgent');
    data.bookings!.data[0]['payment'] = { status: 'pending' };
    expect(buildAlerts(data, 'admin', now).some(alert => alert.category === 'payment')).toBe(false);
  });
  it('does not notify about cancelled equipment or expose another user notification', () => {
    const data = insightFixture();
    data.rentals.data = [{ id: '2', rentalStatus: 'cancelled', endDate: '2026-12-09' }];
    data.notifications.data = [{ id: 'n', userId: 'customer-1', title: 'Private' }, { id: 'a', userId: 'admin-1', title: 'Admin message', type: 'alert' }];
    expect(buildAlerts(data, 'admin-1', now).map(alert => alert.title)).toEqual(['Admin message']);
  });
  it('detects quotation content and schedule changes with stable fingerprints', () => {
    const data = insightFixture();
    data.rfqs.data = [{ id: 'q', status: 'open', offers: [{ id: '1', totalPrice: 100 }] }];
    const before = buildAlerts(data, 'a', now).find(alert => alert.category === 'quotation')!.id;
    data.rfqs.data[0]['offers'] = [{ id: '1', totalPrice: 150 }];
    expect(buildAlerts(data, 'a', now).find(alert => alert.category === 'quotation')!.id).not.toBe(before);
    data.events.data = [{ id: 'e', startDate: '2026-12-12' }];
    const signatures = scheduleSignatures(data);
    data.events.data[0]['startDate'] = '2026-12-13';
    expect(scheduleSignatures(data).get('events:e')!.signature).not.toBe(signatures.get('events:e')!.signature);
  });
  it('uses ratings, exact company ownership and evidence counts while excluding replies and hidden reviews', () => {
    const data = insightFixture();
    data.companies.data = [{ id: '1', name: 'Supplier', ownerId: '7' }]; data.users.data = [{ id: '7', fullName: 'Owner' }];
    data.reviews.data = [{ id: 'a', companyId: '1', rating: 4, targetType: 'service', type: 'review', status: 'visible' }, { id: 'b', companyId: '10', rating: 1 }, { id: 'c', companyId: '1', rating: 1, parentId: 'a' }, { id: 'd', companyId: '1', rating: 1, status: 'hidden' }];
    const score = supplierScores(data, now)[0];
    expect(score.reviewCount).toBe(1); expect(score.score).toBe(80); expect(score.metrics[0].samples).toBe(1);
    expect(score.metrics.find(metric => metric.name === 'Equipment condition')!.score).toBeNull();
    expect(score.coverage).toBeCloseTo(2 / 7 * 100);
  });
  it('measures booking completion only for ended known-status bookings and keeps failed sources unavailable', () => {
    const data = insightFixture(); data.companies.data = [{ id: '1' }];
    data.bookings!.data = [{ companyId: '1', status: 'completed' }, { companyId: '1', status: 'cancelled' }, { companyId: '1', status: 'confirmed', bookingDate: '2027-01-01' }, { companyId: '1', status: 'Invalid faker method', bookingDate: '2026-01-01' }];
    let score = supplierScores(data, now)[0]; expect(score.metrics.find(metric => metric.name === 'Booking completion')!.score).toBe(50);
    data.bookings!.failed = true; score = supplierScores(data, now)[0]; expect(score.metrics.find(metric => metric.name === 'Booking completion')!.score).toBeNull();
  });
  it('does not substitute a descriptive equipment condition for an actual numeric rating', () => {
    const data = insightFixture(); data.companies.data = [{ id: '1' }]; data.reviews.data = [{ companyId: '1', rating: 5, condition: 'good' }];
    expect(supplierScores(data)[0].metrics.find(metric => metric.name === 'Equipment condition')!.score).toBeNull();
    data.reviews.data[0]['conditionRating'] = 3;
    expect(supplierScores(data)[0].metrics.find(metric => metric.name === 'Equipment condition')!.score).toBe(60);
  });
  it('excludes deposits and nonfinalized rentals from finalized event spend', () => {
    const data = insightFixture();
    const event = { id: 'e', name: 'Event', status: 'completed', budgetPlan: { equipment: 120 } };
    data.orders.data = [{ id: '1', eventId: 'e', orderStatus: 'delivered', totalPrice: 50 }, { id: '2', eventId: 'e', orderStatus: 'cancelled', totalPrice: 900 }];
    data.rentals.data = [{ id: 'r', eventId: 'e', rentalStatus: 'returned', totalPrice: 100, securityDeposit: 40 }, { id: 'x', eventId: 'e', rentalStatus: 'delivered', totalPrice: 30, securityDeposit: 10 }];
    const result = analyzeEvent(data, event, [], now);
    expect(result.actual).toBe(110); expect(result.committed).toBe(130); expect(result.variance).toBe(-10); expect(result.eligible).toBe(true);
    expect(eventReport(result).some(section => section.title === 'Rentals')).toBe(true);
  });
  it('never links reviews across transaction types or uses unrelated product reviews as event feedback', () => {
    const data = insightFixture(); data.orders.data = [{ id: '1', eventId: 'e', orderStatus: 'delivered', totalPrice: 10 }];
    data.reviews.data = [{ id: 'a', targetType: 'booking', targetId: '1', rating: 1 }, { id: 'b', targetType: 'product', targetId: '1', rating: 5 }, { id: 'c', targetType: 'order', targetId: '1', rating: 4 }];
    expect(analyzeEvent(data, { id: 'e' }, [], now).reviews.map(row => row['id'])).toEqual(['c']);
  });
  it('does not invent event spending or produce a post-event report for a future event', () => {
    const data = insightFixture(); data.rentals.failed = true;
    const result = analyzeEvent(data, { id: 'e', status: 'confirmed', endDate: '2027-01-01' }, [], now);
    expect(result.actual).toBeNull(); expect(result.eligible).toBe(false); expect(result.planned).toBeNull();
  });
});
