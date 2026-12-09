import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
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
  requests: Rfq[] = [];
  companies: ShopCompany[] = [];
  selected: Rfq | null = null;
  supplierMode: boolean = false;
  companyId: string = '';
  isLoading: boolean = true;
  isBusy: boolean = false;
  errorMessage: string = '';
  successMessage: string = '';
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
    this.isLoading = true;
    this.errorMessage = '';
    try {
      [this.requests, this.companies] = await Promise.all([
        this.service.getRequests(this.supplierMode),
        this.session.getCompanies(),
      ]);
      if (this.supplierMode) {
        this.companyId = (await this.session.getSellerCompany()).id;
      }
      this.selected =
        this.requests.find((request) => request.id === this.selected?.id) ||
        this.requests[0] ||
        null;
    } catch (error) {
      this.requests = [];
      this.selected = null;
      this.errorMessage = error instanceof Error ? error.message : 'تعذر تحميل عروض الأسعار.';
    } finally {
      this.isLoading = false;
      this.changeDetector.markForCheck();
    }
  }

  async switchMode(): Promise<void> {
    this.supplierMode = !this.supplierMode;
    this.selected = null;
    await this.load();
  }
  companyName(id: string): string {
    return this.companies.find((company) => company.id === id)?.name || 'شركة رقم ' + id;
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
    let offers = [...(this.selected?.offers || [])];
    if (this.supplierMode) {
      offers = offers.filter((offer) => offer.companyId === this.companyId);
    }
    return offers.sort((first, second) => first.totalPrice - second.totalPrice);
  }
  async create(): Promise<void> {
    await this.run(async () => {
      this.selected = await this.service.createRequest(this.draft);
      this.draft.title = '';
      this.draft.description = '';
    });
  }
  async submitOffer(): Promise<void> {
    if (!this.selected) {
      return;
    }
    await this.run(async () => {
      this.selected = await this.service.submitOffer(
        this.selected!.id,
        this.offerPrice,
        this.offerTerms,
      );
    });
  }
  async send(offer: RfqOffer): Promise<void> {
    if (!this.selected) {
      return;
    }
    await this.run(async () => {
      this.selected = await this.service.sendMessage(
        this.selected!.id,
        offer.id,
        this.messages[offer.id] || '',
        this.supplierMode,
      );
      this.messages[offer.id] = '';
    });
  }
  async select(offer: RfqOffer): Promise<void> {
    if (!this.selected) {
      return;
    }
    await this.run(async () => {
      this.selected = await this.service.selectOffer(this.selected!.id, offer.id);
    });
  }
  async cancel(): Promise<void> {
    if (!this.selected) {
      return;
    }
    await this.run(async () => {
      this.selected = await this.service.cancelRequest(this.selected!.id);
    });
  }
  private async run(action: () => Promise<void>): Promise<void> {
    if (this.isBusy) {
      return;
    }
    this.isBusy = true;
    this.errorMessage = '';
    this.successMessage = '';
    try {
      await action();
      await this.load();
      this.successMessage = 'تم حفظ التغييرات.';
    } catch (error) {
      this.errorMessage = error instanceof Error ? error.message : 'تعذر حفظ التغييرات.';
    } finally {
      this.isBusy = false;
      this.changeDetector.markForCheck();
    }
  }
}
