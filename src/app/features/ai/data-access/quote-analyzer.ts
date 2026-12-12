// AI Contract & Quote Analyzer.
// Code builds each document from the customer's own records and does all the money math.
// The model only reads the free text (supplier terms, contract clauses, pasted documents) to pull out
// extra costs and terms. Its answer is validated here and only displayed: nothing acts on it.
import { ProductRfq } from '@core/models/rfq.model';
import { recordName } from '@core/models/display-name';
import { Booking } from '../../services/data-access/booking.model';
import { RENTAL_TERMS, Rental } from '../../rentals/data-access/rental-api.models';
import { Rfq } from '../../shop/data-access/shop-models';

export type AnalyzerKind = 'rfq-offer' | 'product-quote' | 'rental' | 'booking' | 'pasted';
export type Risk = 'low' | 'medium' | 'high';

export interface AnalyzerDoc {
  id: string;
  kind: AnalyzerKind;
  title: string;
  supplier: string;
  /** Free text the model reads: terms, clauses, notes. */
  text: string;
  /** Costs already known from the record, in JOD. */
  knownCosts: { label: string; amount: number }[];
  /** Customer budget for the same need, when known (RFQs). */
  budget?: number;
  /** yyyy-mm-dd the offer stops being valid. */
  expiresOn?: string;
  /** Optional scanned page for pasted documents (data:image URL). */
  image?: string;
}

export interface ExtraCost {
  item: string;
  amount: number | null;
  hidden: boolean;
  note: string;
}
export interface DocAnalysis {
  id: string;
  summary: string;
  keyFacts: { label: string; value: string }[];
  extraCosts: ExtraCost[];
  terms: { term: string; risk: Risk; note: string }[];
  missing: string[];
}
export interface QuoteAnalysis {
  documents: DocAnalysis[];
  ranking: { id: string; reason: string }[];
  recommendation: string;
}

export const QUOTE_ANALYZER_PROMPT = `You analyze supplier quotations, rental agreements and service contracts for an event customer in Jordan (currency JOD).
The input is {"documents":[{"id","kind","title","supplier","text","knownCosts":[{"label","amount"}],"budget","expiresOn"}]}. Some documents may come with an image of the page.
For each document:
- summary: one or two plain sentences.
- keyFacts: up to 8 {"label","value"} facts (dates, quantities, delivery, payment schedule, validity, deposit, cancellation).
- extraCosts: every cost written in the text or image that is NOT already in knownCosts (late fees, deposits, setup, overtime, service charge, VAT/tax, cleaning, damage, transport). When knownCosts is empty, list EVERY cost, including the main price, so the costs add up to what the customer pays. amount is a number in JOD; for a percentage, apply it to the price it names (15% of 900 = 135); null only when no amount can be worked out. hidden=true when the cost is conditional, excluded from the headline price, vague or easy to miss. Refundable deposits and conditional fees (late return, damage) go in with hidden=true and the condition in note.
- terms: up to 8 important clauses {"term","risk":"low|medium|high","note"}; high = can cost the customer money or remove their rights.
- missing: things a careful customer should ask about that the document does not state (for example cancellation policy, delivery date, warranty).
Then rank ALL documents from best to worst value for the customer, considering total cost, hidden costs and risk: ranking [{"id","reason"}], and give a short recommendation.
Return {"documents":[{"id","summary","keyFacts","extraCosts","terms","missing"}],"ranking":[...],"recommendation":""}.
Use only the given documents. Never invent prices; copy amounts exactly as written. Write in the same language as the documents when they are Arabic, otherwise English.`;

const text = (v: unknown, max: number) =>
  typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '';
const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const money = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(/[^\d.]/g, '')) : NaN;
  return Number.isFinite(n) && n >= 0 && n < 10_000_000 ? Math.round(n * 100) / 100 : null;
};
const positive = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0);

/** What the model receives: the documents without images or ids it could confuse. */
export function analyzerInput(docs: AnalyzerDoc[]): string {
  return JSON.stringify({
    documents: docs.map(({ image, ...d }) => ({
      ...d,
      text: d.text.slice(0, 6000),
      ...(image ? { note: 'The page image is attached.' } : {}),
    })),
  });
}

/** Keeps only well-formed parts of the model's answer, for the documents that were sent. */
export function parseQuoteAnalysis(raw: unknown, docs: AnalyzerDoc[]): QuoteAnalysis {
  const data = obj(raw);
  const ids = new Set(docs.map((d) => d.id));
  const byId = new Map<string, DocAnalysis>();
  for (const item of list(data['documents'], 20)) {
    const d = obj(item);
    const id = text(d['id'], 80);
    if (!ids.has(id) || byId.has(id)) continue;
    const known = docs.find((x) => x.id === id)!.knownCosts.map((c) => c.amount);
    byId.set(id, {
      id,
      summary: text(d['summary'], 600),
      keyFacts: list(d['keyFacts'], 8)
        .map(obj)
        .map((f) => ({ label: text(f['label'], 60), value: text(f['value'], 200) }))
        .filter((f) => f.label && f.value),
      extraCosts: list(d['extraCosts'], 12)
        .map(obj)
        .map((c) => ({
          item: text(c['item'] ?? c['label'] ?? c['name'], 120),
          amount: money(c['amount']),
          hidden: c['hidden'] === true,
          note: text(c['note'], 240),
        }))
        // shortcut: an extra cost with the same amount as a known cost is treated as that cost; good enough for short quotes.
        .filter((c) => c.item && !(c.amount !== null && known.includes(c.amount))),
      terms: list(d['terms'], 8)
        .map(obj)
        .map((t) => ({
          term: text(t['term'], 200),
          risk: (['low', 'medium', 'high'].includes(t['risk'] as string) ? t['risk'] : 'medium') as Risk,
          note: text(t['note'], 240),
        }))
        .filter((t) => t.term),
      missing: list(d['missing'], 6)
        .map((m) => text(m, 160))
        .filter(Boolean),
    });
  }
  const ranked = new Set<string>();
  const ranking = list(data['ranking'], 20)
    .map(obj)
    .map((r) => ({ id: text(r['id'], 80), reason: text(r['reason'], 300) }))
    .filter((r) => ids.has(r.id) && !ranked.has(r.id) && ranked.add(r.id));
  return {
    documents: docs.map((d) => byId.get(d.id)).filter((d): d is DocAnalysis => !!d),
    ranking,
    recommendation: text(data['recommendation'], 800),
  };
}

export interface CostSummary {
  known: number;
  extra: number;
  /** Extra costs found in the text without a number. */
  unpriced: number;
  total: number;
  flags: string[];
}

/** Money math and rule-based warnings, done in code (never by the model). */
export function costSummary(doc: AnalyzerDoc, analysis: DocAnalysis | undefined, today: string): CostSummary {
  const round = (n: number) => Math.round(n * 100) / 100;
  const known = round(doc.knownCosts.reduce((s, c) => s + c.amount, 0));
  const extras = analysis?.extraCosts ?? [];
  const extra = round(extras.reduce((s, c) => s + (c.amount ?? 0), 0));
  const flags: string[] = [];
  const total = round(known + extra);
  if (doc.budget && total > doc.budget)
    flags.push(`${round(total - doc.budget)} JOD over the ${doc.budget} JOD budget`);
  if (doc.expiresOn && doc.expiresOn < today) flags.push(`Offer expired on ${doc.expiresOn}`);
  const deposit = doc.knownCosts.find((c) => /deposit/i.test(c.label))?.amount ?? 0;
  if (deposit && known && deposit / known >= 0.3)
    flags.push(`Deposit is ${Math.round((deposit / known) * 100)}% of the amount due`);
  if (analysis?.terms.some((t) => t.risk === 'high')) flags.push('Has high-risk terms');
  return { known, extra, unpriced: extras.filter((c) => c.amount === null).length, total, flags };
}

// ----- documents built from the customer's own records -----

export function rfqOfferDocs(rfq: Rfq, companyName: (id: string) => string): AnalyzerDoc[] {
  const needs = rfq.requirements.map((r) => `${r.quantity} × ${r.name}`).join(', ');
  return rfq.offers.map((o) => ({
    id: `offer-${o.id}`,
    kind: 'rfq-offer',
    title: `${rfq.title} — offer`,
    supplier: companyName(o.companyId),
    text: `Request: ${needs}. Event date ${rfq.eventDate}, ${rfq.location}.\nSupplier terms: ${o.terms}${
      o.messages?.length
        ? `\nNegotiation: ${o.messages.map((m) => `${m.senderRole}: ${m.text}`).join(' | ')}`
        : ''
    }`,
    knownCosts: [{ label: 'Offer total', amount: positive(o.totalPrice) }],
    // rfq.deadline is the last day to submit offers, not how long an offer stays valid.
    budget: rfq.budget || undefined,
  }));
}

export function productQuoteDoc(r: ProductRfq, supplier: string): AnalyzerDoc | null {
  if (!r.quote) return null;
  return {
    id: `quote-${r.id}`,
    kind: 'product-quote',
    title: `${r.quantity} × ${r.productName} — price quote`,
    supplier,
    text: `Customer requirements: ${r.requirements}\nSupplier note: ${r.quote.note || '(none)'}`,
    knownCosts: [
      { label: `${r.quantity} × ${r.quote.unitPrice} JOD`, amount: positive(r.quantity * r.quote.unitPrice) },
      { label: 'Delivery fee', amount: positive(r.quote.deliveryFee) },
    ].filter((c) => c.amount > 0),
    expiresOn: r.quote.expiresOn,
  };
}

export function rentalDoc(r: Rental, supplier: string): AnalyzerDoc {
  const terms = r.contract?.snapshot?.terms?.length ? r.contract.snapshot.terms : [...RENTAL_TERMS];
  return {
    id: `rental-${r.id}`,
    kind: 'rental',
    title: `Rental agreement · ${recordName(r, 'Equipment rental')}`,
    supplier: r.contract?.snapshot?.company.name || supplier,
    text: `Items: ${r.items?.map((i) => `${i.quantity} × ${i.productName} at ${i.unitDailyPrice} JOD/day`).join(', ')}.
Period ${r.startDate} to ${r.endDate} (${r.rentalDays} days). Status ${r.rentalStatus}.
Terms:\n- ${terms.join('\n- ')}`,
    knownCosts: [
      { label: 'Rental cost', amount: positive(r.rentalCost) },
      { label: 'Delivery fee', amount: positive(r.deliveryFee) },
      { label: 'Security deposit (refundable)', amount: positive(r.securityDeposit) },
    ].filter((c) => c.amount > 0),
  };
}

export function bookingDoc(b: Booking): AnalyzerDoc {
  return {
    id: `booking-${b.id}`,
    kind: 'booking',
    title: `${b.offeringTitle}${b.packageName ? ` — ${b.packageName}` : ''} booking`,
    supplier: b.companyName,
    text: `Service booking on ${b.bookingDate} ${b.startTime}–${b.endTime} for ${b.guestsCount} guests at ${b.location}. Status ${b.status}, payment ${b.paymentStatus ?? b.payment?.status ?? 'unpaid'}.${
      b.packageComponents?.length ? `\nIncludes: ${b.packageComponents.join(', ')}` : ''
    }${b.specialRequirements ? `\nSpecial requirements: ${b.specialRequirements}` : ''}`,
    knownCosts: [{ label: 'Booking total', amount: positive(b.totalPrice) }],
  };
}

export function pastedDoc(index: number, title: string, supplier: string, body: string, image?: string): AnalyzerDoc {
  return {
    id: `pasted-${index}`,
    kind: 'pasted',
    title: title.trim().slice(0, 120) || `Document ${index}`,
    supplier: supplier.trim().slice(0, 120) || 'Unknown supplier',
    text: body.trim().slice(0, 6000),
    knownCosts: [],
    ...(image ? { image } : {}),
  };
}
