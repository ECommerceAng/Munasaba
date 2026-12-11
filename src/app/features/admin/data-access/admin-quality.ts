import { IntelligenceData, QualityMetric, SupplierScore, amount, bookingEnded, companyFor, completed, excluded, id, rating, record, reviewCompany, rows, sourceIssues, status, text, time, visibleReviews } from './admin-intelligence.models';
import { ReportRecord } from './admin-reports.service';

export function supplierScores(data: IntelligenceData, now = Date.now()): SupplierScore[] {
  const results: SupplierScore[] = data.companies.data.filter(company => id(company['id'])).map(company => {
    const companyId = id(company['id']);
    const reviews = visibleReviews(data).filter(review => reviewCompany(data, review) === companyId);
    const bookings = (data.bookings?.data ?? []).filter(row => companyFor(data, row) === companyId);
    const orders = data.orders.data.filter(row => companyFor(data, row) === companyId);
    const rentals = data.rentals.data.filter(row => companyFor(data, row) === companyId);
    const metric = (name: string, values: (number | null)[], method: string, unavailable = false): QualityMetric => {
      const valid = values.filter((value): value is number => value !== null);
      return { name, samples: unavailable ? 0 : valid.length, score: unavailable || !valid.length ? null : valid.reduce((sum, value) => sum + value, 0) / valid.length, method };
    };
    const rated = (field: string, subset = reviews) => subset.map(row => { const value = rating(row[field]); return value === null ? null : value / 5 * 100; });
    const terminal = bookings.filter(row => bookingEnded(row, now));
    const delivery = [...orders, ...rentals].filter(row => completed(row['orderStatus'] ?? row['rentalStatus'])).map(row => {
      const promised = row['deliveryDate'] ?? (row['rentalStatus'] ? row['startDate'] : undefined);
      const due = time(promised);
      const history = rows(row['statusHistory']).find(entry => status(entry['status']) === 'delivered');
      const delivered = time(row['actualDeliveryDate'] ?? history?.['at'] ?? history?.['changedAt']);
      if (!Number.isFinite(due) || !Number.isFinite(delivered)) return null;
      const limit = typeof promised === 'string' && promised.length === 10 ? due + 86400000 - 1 : due;
      return delivered <= limit ? 100 : 0;
    });
    const invoice = (row: ReportRecord, rental: boolean): number | null => {
      const base = amount(row[rental ? 'rentalCost' : 'subtotal']); const fee = amount(row['deliveryFee']); const adjustment = amount(row[rental ? 'securityDeposit' : 'discount']); const total = amount(row['totalPrice']);
      if ([base, fee, adjustment, total].some(value => value === null)) return null;
      return Math.abs(base! + fee! + (rental ? adjustment! : -adjustment!) - total!) <= .02 ? 100 : 0;
    };
    const metrics = [
      metric('Customer reviews', rated('rating'), 'Mean visible customer rating / 5. Replies and unrated comments excluded.', data.reviews.failed),
      metric('Service quality', rated('rating', reviews.filter(row => ['service', 'venue', 'catering'].includes(status(row['targetType'])))), 'Mean review rating on service, venue and catering listings (a service-quality proxy).', data.reviews.failed || data.services.failed),
      metric('Equipment condition', rated('conditionRating'), 'Explicit customer conditionRating / 5. Descriptive condition strings are not converted into scores.', data.reviews.failed),
      metric('Delivery punctuality', delivery, 'Delivered on/before the promised delivery timestamp. Date-only promises allow the full day. Missing timestamps excluded.', data.orders.failed || data.rentals.failed),
      metric('Booking completion', terminal.map(row => status(row['status']) === 'completed' ? 100 : 0), 'Completed / closed or past-due bookings; cancelled and rejected bookings count as not completed. Future open bookings excluded.', !data.bookings || data.bookings.failed || data.services.failed),
      metric('Pricing transparency', [...orders.filter(row => !excluded(row['orderStatus'])).map(row => invoice(row, false)), ...rentals.filter(row => !excluded(row['rentalStatus'])).map(row => invoice(row, true))], 'Invoice reconciliation proxy: subtotal + fees - discounts (or rental cost + fees + deposit) equals total within 0.02. Missing components excluded; not a customer opinion score.', data.orders.failed || data.rentals.failed),
      metric('Customer satisfaction', rated('satisfactionRating'), 'Explicit satisfactionRating / 5. Overall review ratings are not counted twice.', data.reviews.failed),
    ];
    const available = metrics.filter(metric => metric.score !== null);
    const owner = data.users.data.find(user => id(user['id']) === id(company['ownerId']));
    return { id: companyId, name: text(company['name']), owner: text(owner?.['fullName']), metrics, reviewCount: reviews.filter(row => rating(row['rating']) !== null).length,
      score: available.length ? available.reduce((sum, metric) => sum + metric.score!, 0) / available.length : null, coverage: available.length / metrics.length * 100,
      issues: [...sourceIssues(data, ['users', 'products', 'services', 'reviews', 'orders', 'rentals', 'bookings']), ...(!owner ? ['Owner account could not be matched.'] : []), ...(available.length < metrics.length ? ['Provisional score: missing criteria are excluded and remaining criteria have equal weight. Compare scores together with coverage and sample sizes.'] : [])] };
  });
  for (const user of data.users.data.filter(user => ['serviceProvider', 'equipmentOwner'].includes(String(user['role'])) && id(user['id']) && !data.companies.data.some(company => id(company['ownerId']) === id(user['id'])))) {
    results.push({ id: `account-${id(user['id'])}`, name: text(user['fullName']), owner: text(user['fullName']), score: null, coverage: 0, reviewCount: 0,
      metrics: ['Customer reviews', 'Service quality', 'Equipment condition', 'Delivery punctuality', 'Booking completion', 'Pricing transparency', 'Customer satisfaction'].map(name => ({ name, score: null, samples: 0, method: 'No company could be linked to this supplier account; no evidence was attributed.' })),
      issues: [data.companies.failed ? 'Company source is unavailable; ownership cannot be verified.' : 'Supplier account has no linked company. A quality score cannot be verified.'] });
  }
  return results;
}
