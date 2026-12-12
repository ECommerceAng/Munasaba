import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AiService } from '@core/ai/ai.service';
import { AuthService } from '@core/auth/auth.service';
import { readableName } from '@core/models/display-name';
import { RfqsApiService } from '@core/api/rfqs-api.service';
import { RentalService } from '../../rentals/data-access/rental.service';
import { MemberFiveDataService } from '../../services/data-access/member-five-data.service';
import { RfqsService, today } from '../../shop/data-access/rfqs-service';
import { ShopSession } from '../../shop/data-access/shop-session';
import { readEquipmentPhoto } from '../data-access/equipment-photo';
import {
  AnalyzerDoc,
  CostSummary,
  DocAnalysis,
  QUOTE_ANALYZER_PROMPT,
  QuoteAnalysis,
  analyzerInput,
  bookingDoc,
  costSummary,
  parseQuoteAnalysis,
  pastedDoc,
  productQuoteDoc,
  rentalDoc,
  rfqOfferDocs,
} from '../data-access/quote-analyzer';

const MAX_DOCS = 6;
const GROUPS: { kind: AnalyzerDoc['kind']; label: string }[] = [
  { kind: 'rfq-offer', label: 'Supplier offers on your quote requests' },
  { kind: 'product-quote', label: 'Product price quotes' },
  { kind: 'rental', label: 'Rental agreements' },
  { kind: 'booking', label: 'Service bookings' },
  { kind: 'pasted', label: 'Pasted documents' },
];

/** AI Contract & Quote Analyzer: extracts terms and hidden costs and compares offers. Read-only. */
@Component({
  selector: 'app-quote-analyzer-page',
  standalone: false,
  templateUrl: './quote-analyzer-page.html',
  styleUrls: ['./equipment-ai-page.scss', './quote-analyzer-page.scss'],
})
export class QuoteAnalyzerPage implements OnInit {
  private readonly ai = inject(AiService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly bids = inject(RfqsService);
  private readonly quotes = inject(RfqsApiService);
  private readonly rentals = inject(RentalService);
  private readonly services = inject(MemberFiveDataService);
  private readonly session = inject(ShopSession);

  readonly groups = GROUPS;
  readonly maxDocs = MAX_DOCS;
  readonly docs = signal<AnalyzerDoc[]>([]);
  readonly picked = signal<Set<string>>(new Set());
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly analysis = signal<QuoteAnalysis | null>(null);
  /** Documents of the last analysis, in the order they were sent. */
  readonly analyzed = signal<AnalyzerDoc[]>([]);
  readonly model = signal('');
  paste = { title: '', supplier: '', body: '', image: '' };
  private pastedCount = 0;

  readonly rows = computed(() => {
    const a = this.analysis();
    if (!a) return [];
    const rank = (id: string) => {
      const i = a.ranking.findIndex((r) => r.id === id);
      return i < 0 ? 99 : i;
    };
    return this.analyzed()
      .map((doc) => {
        const result: DocAnalysis | undefined = a.documents.find((d) => d.id === doc.id);
        const cost: CostSummary = costSummary(doc, result, today());
        return { doc, result, cost, rank: rank(doc.id), reason: a.ranking.find((r) => r.id === doc.id)?.reason ?? '' };
      })
      .sort((x, y) => x.rank - y.rank || x.cost.total - y.cost.total);
  });

  async ngOnInit() {
    try {
      await this.auth.ready;
      const user = this.auth.requireAccount(['customer']);
      const companies = await this.session.getCompanies().catch(() => []);
      const name = (id: string) => readableName(companies.find((c) => c.id === id)?.name) || 'Company unavailable';
      // Each source loads on its own so one failing API does not hide the others.
      const [bids, quotes, rentals, bookings] = await Promise.all([
        this.bids.getRequests(false).catch(() => []),
        this.quotes.mine(false).catch(() => []),
        firstValueFrom(this.rentals.listRentals({ userId: user.id })).catch(() => []),
        this.services.getMyBookings(user.id).catch(() => []),
      ]);
      if (this.auth.requireAccount(['customer']).id !== user.id) return;
      this.docs.set([
        ...bids.flatMap((r) => rfqOfferDocs(r, name)),
        ...quotes.map((q) => productQuoteDoc(q, name(q.companyId))).filter((d): d is AnalyzerDoc => !!d),
        ...rentals.filter((r) => r.userId === user.id).map((r) => rentalDoc(r, name(r.companyId))),
        ...bookings.map(bookingDoc),
      ]);
      const rfq = this.route.snapshot.queryParamMap.get('rfq');
      if (rfq) {
        const ids = bids.find((r) => r.id === rfq)?.offers.map((o) => `offer-${o.id}`) ?? [];
        this.picked.set(new Set(ids.slice(0, MAX_DOCS)));
      }
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Your documents could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }

  docsOf(kind: AnalyzerDoc['kind']) {
    return this.docs().filter((d) => d.kind === kind);
  }

  toggle(id: string, on: boolean) {
    const next = new Set(this.picked());
    if (on && next.size >= MAX_DOCS) {
      this.error.set(`Choose up to ${MAX_DOCS} documents at a time.`);
      return;
    }
    if (on) next.add(id);
    else next.delete(id);
    this.error.set('');
    this.picked.set(next);
  }

  knownTotal(doc: AnalyzerDoc) {
    return doc.knownCosts.reduce((s, c) => s + c.amount, 0);
  }

  async chooseImage(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    this.paste.image = '';
    if (!file) return;
    try {
      this.paste.image = await readEquipmentPhoto(file);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Choose a PNG, JPEG or WebP image.');
    }
  }

  addPasted() {
    if (!this.paste.body.trim() && !this.paste.image) {
      this.error.set('Paste the document text or add a photo of it.');
      return;
    }
    const doc = pastedDoc(++this.pastedCount, this.paste.title, this.paste.supplier, this.paste.body, this.paste.image || undefined);
    this.docs.update((list) => [...list, doc]);
    this.paste = { title: '', supplier: '', body: '', image: '' };
    this.toggle(doc.id, true);
  }

  removePasted(id: string) {
    this.docs.update((list) => list.filter((d) => d.id !== id));
    this.toggle(id, false);
  }

  async analyze() {
    const docs = this.docs().filter((d) => this.picked().has(d.id));
    if (!docs.length || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.analysis.set(null);
    try {
      const images = docs.map((d) => d.image).filter((i): i is string => !!i);
      const res = await this.ai.json<unknown>(QUOTE_ANALYZER_PROMPT, analyzerInput(docs), images.length ? images : undefined);
      const result = parseQuoteAnalysis(res.data, docs);
      if (!result.documents.length) throw new Error('The AI could not read these documents. Try again.');
      this.analyzed.set(docs);
      this.analysis.set(result);
      this.model.set(res.model);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'The analysis failed. Try again.');
    } finally {
      this.busy.set(false);
    }
  }
}
