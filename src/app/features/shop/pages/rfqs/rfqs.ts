import { QuoteCandidate } from '../../data-access/shopping-ai.service';
import { AuthService } from '@core/auth/auth.service';
import { ChangeDetectorRef, Component, OnInit, inject, signal, computed } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { EventsService } from '../../../events/data-access/events.service';
import { EventItem } from '../../../events/data-access/event.model';
import { Rfq, RfqOffer, ShopCompany } from '../../data-access/shop-models';
import { RfqsService, today } from '../../data-access/rfqs-service';
import { ShopSession } from '../../data-access/shop-session';

@Component({
  selector: 'app-rfqs',
  standalone: false,
  templateUrl: './rfqs.html',
  styleUrl: './rfqs.scss',
})
export class Rfqs implements OnInit {
  readonly auth = inject(AuthService);
  readonly requests = signal<Rfq[]>([]);
  readonly companies = signal<ShopCompany[]>([]);
  readonly events = signal<EventItem[]>([]);
  private readonly eventsApi = inject(EventsService);
  readonly selected = signal<Rfq | null>(null);
  readonly supplierMode = signal<boolean>(false);
  readonly companyId = signal<string>('');
  readonly isLoading = signal<boolean>(true);
  readonly isBusy = signal<boolean>(false);
  readonly errorMessage = signal<string>('');
  readonly successMessage = signal<string>('');
  readonly confirmOffer = signal<RfqOffer | null>(null);
  readonly analysisOffers = computed<QuoteCandidate[]>(() => {
    const list = this.selected()?.offers || [];
    return list
      .filter(
        (o) =>
          o.status !== 'rejected' && (!this.supplierMode() || o.companyId === this.companyId()),
      )
      .slice(0, 20)
      .map((o) => ({
        id: o.id,
        supplier: this.companyName(o.companyId),
        total: o.totalPrice,
        terms: o.terms,
      }));
  });
  offerPrice: number = 0;
  offerTerms: string = '';
  messages: Record<string, string> = {};
  readonly today = today();
  readonly labels: Record<string, string> = {
    open: 'مفتوح',
    selected: 'تم اختيار عرض',
    closed: 'مغلق',
    cancelled: 'ملغي',
    submitted: 'مقدّم',
    accepted: 'مقبول',
    rejected: 'مرفوض',
  };
  draft: Omit<Rfq, 'id'> = {
    userId: '',
    eventId: null,
    title: '',
    description: '',
    eventType: 'conference',
    requirements: [{ name: '', quantity: 1 }],
    budget: 0,
    eventDate: '',
    deadline: '',
    location: '',
    invitedCompanyIds: [],
    offers: [],
    selectedOfferId: null,
    status: 'open',
    createdAt: '',
  };

  constructor(
    private readonly service: RfqsService,
    private readonly session: ShopSession,
    private readonly changeDetector: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    void this.load();
  }
  async load(): Promise<void> {
    await this.auth.ready;
    this.supplierMode.set(this.auth.isSupplier());
    this.isLoading.set(true);
    this.errorMessage.set('');
    try {
      const [requests, companies] = await Promise.all([
        this.service.getRequests(this.supplierMode()),
        this.session.getCompanies(),
      ]);
      this.requests.set(requests);
      this.companies.set(companies);
      if (this.supplierMode()) {
        this.companyId.set((await this.session.getSellerCompany()).id);
      } else if (!this.events().length) {
        // Events only prefill the form; a failure here must not hide the requests.
        const events = await Promise.resolve()
          .then(() => firstValueFrom(this.eventsApi.listByUser(this.auth.requireAccount(['customer']).id)))
          .catch(() => []);
        this.events.set(events);
      }
      const selected =
        requests.find((request) => request.id === this.selected()?.id) || requests[0];
      if (selected) this.openRequest(selected);
      else {
        this.selected.set(null);
        this.confirmOffer.set(null);
      }
    } catch (error) {
      this.requests.set([]);
      this.selected.set(null);
      this.errorMessage.set(error instanceof Error ? error.message : 'تعذر تحميل عروض الأسعار.');
    } finally {
      this.isLoading.set(false);
      this.changeDetector.markForCheck();
    }
  }

  /** Prefills the request from one of the customer's events and its requirements list. */
  useEvent(id: string): void {
    const event = this.events().find((e) => e.id === id);
    this.draft.eventId = event?.id ?? null;
    if (!event) return;
    this.draft.title ||= event.name;
    this.draft.eventType = event.eventType;
    this.draft.eventDate = event.startDate;
    this.draft.location = [event.location?.city, event.location?.address].filter(Boolean).join(', ');
    this.draft.budget = event.budget || 0;
    this.draft.description ||= event.description || `${event.guestsCount} guests`;
    const needs = (event.requirements ?? []).filter((r) => r.name?.trim() && r.quantity >= 1);
    if (needs.length) this.draft.requirements = needs.map((r) => ({ name: r.name, quantity: r.quantity }));
  }
  openRequest(request: Rfq): void {
    this.selected.set(request);
    this.confirmOffer.set(null);
    this.offerPrice = 0;
    this.offerTerms = '';
    const own = request.offers.find((o) => o.companyId === this.companyId());
    if (own) {
      this.offerPrice = own.totalPrice;
      this.offerTerms = own.terms;
    }
  }
  companyName(id: string): string {
    return this.companies().find((company) => company.id === id)?.name || 'الشركة غير متاحة';
  }
  invite(id: string, checked: boolean): void {
    if (checked) {
      this.draft.invitedCompanyIds = [...new Set([...this.draft.invitedCompanyIds, id])];
    } else {
      this.draft.invitedCompanyIds = this.draft.invitedCompanyIds.filter(
        (companyId) => companyId !== id,
      );
    }
  }
  get offers(): RfqOffer[] {
    let offers = [...(this.selected()?.offers || [])];
    if (this.supplierMode()) {
      offers = offers.filter((offer) => offer.companyId === this.companyId());
    }
    return offers.sort((first, second) => first.totalPrice - second.totalPrice);
  }
  async create(): Promise<void> {
    await this.run(async () => {
      this.selected.set(await this.service.createRequest(this.draft));
      this.draft.title = '';
      this.draft.description = '';
    });
  }
  async submitOffer(): Promise<void> {
    if (!this.selected()) {
      return;
    }
    await this.run(async () => {
      this.selected.set(
        await this.service.submitOffer(this.selected()!.id, this.offerPrice, this.offerTerms),
      );
    });
  }
  async send(offer: RfqOffer): Promise<void> {
    if (!this.selected()) {
      return;
    }
    await this.run(async () => {
      this.selected.set(
        await this.service.sendMessage(
          this.selected()!.id,
          offer.id,
          this.messages[offer.id] || '',
          this.supplierMode(),
        ),
      );
      this.messages[offer.id] = '';
    });
  }
  async select(offer: RfqOffer): Promise<void> {
    if (!this.selected()) {
      return;
    }
    await this.run(async () => {
      this.selected.set(await this.service.selectOffer(this.selected()!.id, offer.id));
      this.confirmOffer.set(null);
    });
  }
  async cancel(): Promise<void> {
    if (!this.selected()) {
      return;
    }
    await this.run(async () => {
      this.selected.set(await this.service.cancelRequest(this.selected()!.id));
    });
  }
  private async run(action: () => Promise<void>): Promise<void> {
    if (this.isBusy()) {
      return;
    }
    this.isBusy.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');
    try {
      await action();
      await this.load();
      this.successMessage.set('تم حفظ التغييرات.');
    } catch (error) {
      this.errorMessage.set(error instanceof Error ? error.message : 'تعذر حفظ التغييرات.');
    } finally {
      this.isBusy.set(false);
      this.changeDetector.markForCheck();
    }
  }
}
