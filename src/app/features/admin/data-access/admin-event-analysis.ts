import { EventAnalysis, IntelligenceData, SupplierScore, amount, bookingEnded, companyFor, completed, excluded, id, record, rows, sourceIssues, status, text, time, visibleReviews } from './admin-intelligence.models';
import { ReportRecord, ReportSection } from './admin-reports.service';
import { formatAdminDetail } from '../components/admin-detail-format';
import { safeDetails } from './admin-completed-report';

export function analyzeEvent(data: IntelligenceData, event: ReportRecord, scores: SupplierScore[], now = Date.now()): EventAnalysis {
  const eventId = id(event['id']);
  const linked = (row: ReportRecord) => !!eventId && (id(row['eventId']) === eventId || rows(row['items']).some(item => id(item['eventId']) === eventId));
  const orders = data.orders.data.filter(linked), rentals = data.rentals.data.filter(linked), bookings = (data.bookings?.data ?? []).filter(linked);
  const issues = sourceIssues(data, ['orders', 'rentals', 'bookings', 'reviews', 'companies']);
  const date = time(event['endDate']);
  const eligible = status(event['status']) === 'completed' || ['planning', 'confirmed'].includes(status(event['status'])) && Number.isFinite(date) && date + 86400000 <= now;
  const plan = Object.values(record(event['budgetPlan']));
  const planned = plan.length ? (plan.every(value => amount(value) !== null) ? plan.reduce<number>((sum, value) => sum + amount(value)!, 0) : null) : amount(event['budget']);
  const transactions = [...orders.map(row => ({ row, state: row['orderStatus'], rental: false })), ...rentals.map(row => ({ row, state: row['rentalStatus'], rental: true })), ...bookings.map(row => ({ row, state: row['status'], rental: false }))];
  const transactionDetails = (row: ReportRecord): string => {
    const kind = 'orderStatus' in row ? 'Order' : 'rentalStatus' in row ? 'Rental' : 'Booking';
    const reference = text(row[kind === 'Order' ? 'orderNumber' : kind === 'Rental' ? 'rentalNumber' : 'bookingNumber'], id(row['id']) ? `#${id(row['id'])}` : 'reference unavailable');
    const items = rows(row['items']).filter(item => !id(item['eventId']) || id(item['eventId']) === eventId).map(item => {
      const product = data.products.data.find(product => id(product['id']) === id(item['productId']));
      const name = text(item['productName'], '') || text(item['name'], '') || text(product?.['name'], '') || (id(item['productId']) ? `Product #${id(item['productId'])}` : 'Item name unavailable');
      const quantity = amount(item['quantity']);
      return quantity !== null && quantity > 0 ? `${name} × ${quantity}` : name;
    });
    if (!items.length && id(row['serviceId'])) {
      const listing = data.services.data.find(service => id(service['id']) === id(row['serviceId']));
      items.push(text(row['serviceName'], '') || text(listing?.['name'], '') || `Service #${id(row['serviceId'])}`);
    }
    return `${kind} ${reference}\nItems: ${items.length ? items.join('; ') : 'Item details unavailable in the recorded transaction.'}`;
  };
  let invalidCosts = 0;
  const cost = (row: ReportRecord, rental: boolean): number | null => {
    const itemEvents = new Set(rows(row['items']).map(item => id(item['eventId'])).filter(Boolean));
    if (itemEvents.size > 1 || !id(row['eventId']) && itemEvents.size) { invalidCosts++; return null; }
    const total = amount(row['totalPrice']); const deposit = rental ? amount(row['securityDeposit']) : 0;
    if (total === null || deposit === null || deposit > total) { invalidCosts++; return null; }
    return total - deposit;
  };
  const active = transactions.filter(item => !excluded(item.state) && status(record(item.row['payment'])['status']) !== 'refunded');
  const costs = active.map(item => ({ ...item, cost: cost(item.row, item.rental) }));
  const costsFailed = data.orders.failed || data.rentals.failed || !data.bookings || data.bookings.failed;
  const committed = costsFailed || costs.some(item => item.cost === null) ? null : costs.reduce((sum, item) => sum + item.cost!, 0);
  const finalized = costs.filter(item => item.rental ? ['returned', 'completed'].includes(status(item.state)) : 'orderStatus' in item.row ? ['delivered', 'completed'].includes(status(item.state)) : status(item.state) === 'completed');
  const actual = costsFailed || finalized.some(item => item.cost === null) ? null : finalized.reduce((sum, item) => sum + item.cost!, 0);
  if (invalidCosts) issues.push(`${invalidCosts} transaction costs could not be verified or span multiple events; no fees or deposits were guessed.`);
  if (planned === null) issues.push('Planned budget is missing or invalid.');
  const exceptions = transactions.filter(item => excluded(item.state) || status(record(item.row['payment'])['status']) === 'refunded');
  const cancelled = exceptions.length;
  for (const { row, state } of exceptions) {
    const payment = status(record(row['payment'])['status']);
    const reason = text(row['cancellationReason'], '') || text(row['rejectionReason'], '') || text(row['refundReason'], 'No reason recorded.');
    issues.push(`${transactionDetails(row)}\nStatus: ${text(state)}${payment ? ` · Payment: ${payment}` : ''}\nRecorded reason: ${reason}`);
  }
  const lateRentals = rentals.filter(row => Number.isFinite(time(row['actualReturnDate'])) && Number.isFinite(time(row['endDate'])) && time(row['actualReturnDate']) > time(row['endDate']) + (String(row['endDate']).length === 10 ? 86400000 - 1 : 0));
  const late = lateRentals.length;
  for (const row of lateRentals)
    issues.push(`${transactionDetails(row)}\nLate return · Status: ${text(row['rentalStatus'])}\nReturn deadline: ${text(row['endDate'])}\nActual return: ${text(row['actualReturnDate'])}`);
  const unresolved = rows(event['tasks']).filter(task => task['done'] !== true && status(task['status']) !== 'completed');
  for (const task of unresolved)
    issues.push(`Unfinished task: ${text(task['title'], '') || text(task['name'], '') || (id(task['id']) ? `#${id(task['id'])}` : 'Task title unavailable')}\nStatus: ${text(task['status'], 'Not marked complete')}${task['dueDate'] ? `\nDue date: ${text(task['dueDate'])}` : ''}`);
  const targetIds: Record<string, Set<string>> = { order: new Set(orders.map(row => id(row['id']))), rental: new Set(rentals.map(row => id(row['id']))), booking: new Set(bookings.map(row => id(row['id']))) };
  const reviews = visibleReviews(data).filter(review => !!eventId && (id(review['eventId']) === eventId || targetIds[status(review['targetType'])]?.has(id(review['targetId']))));
  const companyIds = new Set(transactions.map(item => companyFor(data, item.row)).filter(Boolean));
  const suppliers = scores.filter(score => companyIds.has(score.id));
  const terminal = bookings.filter(row => bookingEnded(row, now));
  const completion = !data.bookings || data.bookings.failed || !terminal.length ? null : terminal.filter(row => status(row['status']) === 'completed').length / terminal.length * 100;
  const variance = planned !== null && actual !== null ? actual - planned : null;
  const insights: string[] = [];
  if (variance !== null && variance > 0) insights.push('Finalized recorded spending exceeds the plan. Review high-cost suppliers before the next event.');
  if (cancelled) insights.push('Review cancellation and rejection reasons and confirm supplier availability earlier.');
  if (late) insights.push('Agree return windows and send equipment-return reminders earlier.');
  if (completion !== null && completion < 100) insights.push('Follow up on unfinished bookings and capture completion or cancellation reasons.');
  if (!reviews.length && !Object.keys(record(event['feedback'])).length) insights.push('Collect event-specific feedback; unrelated product reviews are excluded.');
  if (suppliers.some(supplier => supplier.score !== null && supplier.score < 70)) insights.push('Review the evidence for lower-scoring suppliers before rebooking.');
  if (!insights.length) insights.push('No additional improvement rule was triggered by the available records. This does not establish that the event was issue-free.');
  return { event, eligible, planned, committed, actual, variance, bookings, orders, rentals, reviews, suppliers, completion, issues, insights };
}
export function qualityReport(score: SupplierScore): ReportSection[] {
  return [{ title: `Supplier performance: ${score.name}`, description: `Company #${score.id} | Owner: ${score.owner}`, columns: ['Criterion', 'Score / 100', 'Evidence count', 'Method'], rows: score.metrics.map(metric => [metric.name, metric.score === null ? 'Unavailable' : metric.score.toFixed(1), String(metric.samples), metric.method]), notes: [`Provisional composite: ${score.score === null ? 'Unavailable' : score.score.toFixed(1)} / 100. Criteria coverage: ${score.coverage.toFixed(0)}%. Equal weight over available criteria only.`, ...score.issues] }];
}
export function eventReport(analysis: EventAnalysis): ReportSection[] {
  const name = text(analysis.event['name']); const money = (value: number | null) => value === null ? 'Unavailable' : value.toFixed(2);
  const details = (title: string, entries: ReportRecord[]): ReportSection => ({ title, description: name, columns: ['Entry', 'Details'], rows: entries.map((entry, index) => [String(index + 1), formatAdminDetail(safeDetails(entry))]), notes: [] });
  return [
    { title: `Post-event report: ${name}`, description: `Event #${text(analysis.event['id'])}`, columns: ['Metric', 'Value'], rows: [['Planned budget', money(analysis.planned)], ['Committed recorded spend', money(analysis.committed)], ['Finalized recorded spend', money(analysis.actual)], ['Finalized spend minus plan', money(analysis.variance)], ['Booking completion', analysis.completion === null ? 'Unavailable' : `${analysis.completion.toFixed(1)}%`]], notes: ['Spending is recorded transaction value, not an audited cash ledger. Refundable rental deposits excluded. Only delivered/completed orders, returned/completed rentals and completed bookings enter finalized spend. Other non-cancelled records enter committed spend. Currency is not inferred. Supplier scores reflect current all-time evidence, not solely this event.', ...analysis.issues] },
    details('Event profile, budget plan, tasks, schedule, risks and feedback', [analysis.event]), details('Purchase orders', analysis.orders), details('Rentals', analysis.rentals), details('Bookings', analysis.bookings), details('Event-linked customer reviews', analysis.reviews), ...analysis.suppliers.flatMap(qualityReport),
    { title: 'Improvement insights', description: name, columns: ['Insight'], rows: analysis.insights.map(insight => [insight]), notes: [] },
  ];
}
