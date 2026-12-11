import { AdminAlert, IntelligenceData, completed, excluded, id, record, rows, status, text, time } from './admin-intelligence.models';
import { ReportRecord } from './admin-reports.service';

export function fingerprint(value: unknown): string {
  let hash = 2166136261; const input = JSON.stringify(value) ?? '';
  for (let index = 0; index < input.length; index++) hash = Math.imul(hash ^ input.charCodeAt(index), 16777619);
  return (hash >>> 0).toString(36);
}
export function buildAlerts(data: IntelligenceData, adminId: string, now = Date.now()): AdminAlert[] {
  const alerts: AdminAlert[] = [];
  const add = (category: string, key: string, title: string, detail: string, at: unknown, path: string, severity: AdminAlert['severity'] = 'info', queryParams?: AdminAlert['queryParams']) => {
    alerts.push({ id: `${category}:${key}`, category, title, detail, at: Number.isFinite(time(at)) ? String(at) : '', path, severity, queryParams });
  };
  const reminder = (category: string, key: string, title: string, due: unknown, path: string, queryParams?: AdminAlert['queryParams']) => {
    const at = time(due); if (!Number.isFinite(at) || at > now + 7 * 86400000) return;
    const overdue = at < now;
    const dateLabel = typeof due === 'string' && due.length === 10 ? new Date(at).toLocaleDateString('en-GB', { timeZone: 'UTC', dateStyle: 'medium' }) : new Date(at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
    add(category, `${key}:${due}:${overdue ? 'overdue' : 'upcoming'}`, `${overdue ? 'Overdue: ' : 'Upcoming: '}${title}`, `Due ${dateLabel}`, due, path, overdue ? 'urgent' : 'warning', queryParams);
  };
  const equipmentName = (row: ReportRecord, fallback: string) => {
    const names = rows(row['items']).map(item => {
      const productId = id(item['productId']);
      return id(item['productName']) || (productId ? id(data.products.data.find(product => id(product['id']) === productId)?.['name']) : '');
    });
    return [...new Set(names.filter(Boolean))].join(', ') || fallback;
  };
  for (const key of ['orders', 'rentals', 'bookings'] as const) {
    for (const row of data[key]?.data ?? []) {
      if (!id(row['id'])) continue;
      const state = status(row['orderStatus'] ?? row['rentalStatus'] ?? row['status']);
      if (!state) continue;
      const reference = text(row['orderNumber'] ?? row['rentalNumber'] ?? row['bookingNumber'] ?? row['id']);
      const path = key === 'bookings' ? '/admin/bookings' : '/admin/transactions';
      const history = rows(row['statusHistory']); const last = history[history.length - 1];
      if (['confirmed', 'approved'].includes(state)) add('confirmation', `${key}:${row['id']}:${state}`, `${reference}: ${state}`, `${key === 'bookings' ? 'Booking' : 'Transaction'} confirmation recorded by the platform.`, last?.['at'] ?? last?.['changedAt'] ?? row['createdAt'], path);
      if (!excluded(state)) {
        const payment = record(row['payment']);
        if (['pending', 'unpaid', 'partially_paid', 'overdue'].includes(status(payment['status']))) reminder('payment', `${key}:${row['id']}`, `${reference} payment`, payment['dueDate'] ?? payment['deadline'] ?? row['paymentDeadline'] ?? row['paymentDueDate'], path);
        if (key === 'rentals') {
          if (!completed(state)) reminder('delivery', `rental:${row['id']}`, `Deliver ${equipmentName(row, 'rental equipment')}`, row['deliveryDate'] ?? row['startDate'], path, { kind: 'rental', rentalId: id(row['id']) });
          if (!['returned', 'completed'].includes(state)) {
            reminder('return', `rental:${row['id']}`, `Return ${equipmentName(row, 'Rental equipment')}`, row['endDate'], path, { kind: 'rental', rentalId: id(row['id']) });
          }
        }
        if (key === 'orders' && !completed(state)) reminder('delivery', `order:${row['id']}`, `Deliver ${equipmentName(row, 'ordered equipment')}`, row['deliveryDate'], path, { kind: 'order', orderId: id(row['id']) });
        if (key === 'bookings' && !completed(state)) reminder('booking', `booking:${row['id']}`, `${reference} booking`, row['bookingDate'], path);
      }
    }
  }
  for (const quote of data.rfqs.data) {
    if (!id(quote['id'])) continue;
    if (rows(quote['offers']).length || ['quoted', 'accepted', 'rejected'].includes(status(quote['status'])) || Object.keys(record(quote['quote'])).length) {
      add('quotation', `${quote['id']}:${fingerprint([quote['status'], quote['offers'], quote['quote'], quote['selectedOfferId']])}`, `Quotation: ${text(quote['title'] ?? quote['productName'] ?? quote['id'])}`, `${rows(quote['offers']).length} offer(s); status: ${text(quote['status'])}`, quote['updatedAt'] ?? quote['createdAt'], '/admin/alerts');
    }
    if (['open', 'pending', 'quoted'].includes(status(quote['status']))) reminder('quotation', `rfq:${quote['id']}`, 'Quotation deadline', quote['deadline'] ?? record(quote['quote'])['expiresOn'], '/admin/alerts');
  }
  for (const event of data.events.data) {
    if (!id(event['id']) || excluded(event['status']) || status(event['status']) === 'completed') continue;
    if (!['planning', 'confirmed'].includes(status(event['status']))) continue;
    reminder('milestone', `event:${event['id']}`, text(event['name']), event['startDate'], '/admin/post-event-reports');
    for (const milestone of [...rows(event['schedule']), ...rows(event['tasks'])]) {
      if (milestone['done'] === true || status(milestone['status']) === 'completed') continue;
      let due = milestone['dueDate'] ?? milestone['startDate'] ?? milestone['startTime'];
      if (typeof due === 'string' && /^\d{2}:\d{2}/.test(due) && typeof event['startDate'] === 'string') due = `${event['startDate'].slice(0, 10)}T${due}`;
      reminder('milestone', `${event['id']}:${id(milestone['id']) || fingerprint(milestone)}`, `${text(event['name'])}: ${text(milestone['title'])}`, due, '/admin/post-event-reports');
    }
  }
  for (const notification of data.notifications.data) {
    const target = id(notification['userId']);
    if (!id(notification['id']) || ![adminId, 'admin', 'platform-admin', 'platform-support'].includes(target) || notification['isRead'] === true) continue;
    if (Number.isFinite(time(notification['scheduledAt'])) && time(notification['scheduledAt']) > now) continue;
    const support = status(notification['type']) === 'support-message';
    add('platform', id(notification['id']), text(notification['title']), support ? 'New contact message awaiting review.' : text(notification['message']), notification['createdAt'], support ? '/admin/contact-inbox' : '/admin/alerts', status(notification['priority']) === 'urgent' ? 'urgent' : 'info');
  }
  return alerts.sort((a, b) => ({ urgent: 0, warning: 1, info: 2 })[a.severity] - ({ urgent: 0, warning: 1, info: 2 })[b.severity] || Date.parse(b.at) - Date.parse(a.at));
}
export function scheduleSignatures(data: IntelligenceData): Map<string, { signature: string; title: string; path: string }> {
  const result = new Map<string, { signature: string; title: string; path: string }>();
  for (const key of ['events', 'bookings'] as const) for (const row of data[key]?.data ?? []) {
    if (!id(row['id'])) continue;
    const signature = fingerprint(key === 'events' ? [row['startDate'], row['endDate'], row['schedule']] : [row['bookingDate'], row['startTime'], row['endTime']]);
    result.set(`${key}:${row['id']}`, { signature, title: text(row['name'] ?? row['bookingNumber'] ?? row['id']), path: key === 'events' ? '/admin/post-event-reports' : '/admin/bookings' });
  }
  return result;
}
