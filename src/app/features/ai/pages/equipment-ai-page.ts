import {
  Component,
  computed,
  effect,
  inject,
  OnInit,
  OnDestroy,
  signal,
  untracked,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { DOCUMENT } from '@angular/common';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { ProductService } from '../../marketplace/data-access/product.service';
import { Product, getProductImage } from '../../marketplace/data-access/marketplace.models';
import { inventoryCounts } from '../../seller/data-access/inventory.models';
import {
  calendarDay,
  getDailyStock,
  getStockReservations,
  nextCalendarDate,
  StockReservation,
} from '../../rentals/data-access/rental-quote';
import { rentalPaymentSummary } from '../../rentals/data-access/rental-payment';
import { SellerProductService } from '../../seller/data-access/seller-product.service';
import { CartService } from '../../shop/data-access/cart.service';
import { EventsService } from '../../events/data-access/events.service';
import { EventItem, AiSession } from '../../events/data-access/event.model';
import { EquipmentAiService } from '../data-access/equipment-ai.service';
import {
  EquipmentAiInput,
  EquipmentAiMode,
  EquipmentAiResult,
  EquipmentOffer,
  EQUIPMENT_TOOLS,
  PhotoAdjustments,
  aiText,
  productFromAssetCode,
  trackingFor,
  assetTrackingUrl,
} from '../data-access/equipment-ai.models';
import { readEquipmentPhoto, PhotoBackground } from '../data-access/equipment-photo';
import { EquipmentPhotoService } from '../data-access/equipment-photo.service';
import { environment } from '../../../../environments/environment';
import { Rental } from '../../rentals/data-access/rental-api.models';
import { EquipmentPdfStorageService } from '../data-access/equipment-pdf-storage.service';

const PATHS: Record<EquipmentAiMode, string> = {
  recommend: 'equipment',
  compare: 'comparison',
  visual: 'visual-search',
  seller: 'seller-assistant',
  enhance: 'photo-enhancer',
  condition: 'condition-check',
  pricing: 'pricing-advisor',
  tracking: 'inventory-tracking',
};
@Component({
  selector: 'app-equipment-ai-page',
  standalone: false,
  templateUrl: './equipment-ai-page.html',
  styleUrl: './equipment-ai-page.scss',
})
export class EquipmentAiPage implements OnInit, OnDestroy {
  private document = inject(DOCUMENT);
  private sanitizer = inject(DomSanitizer);
  private pdfStorage = inject(EquipmentPdfStorageService);
  readonly pdfUrl = signal<SafeUrl | null>(null);
  readonly pdfBusy = signal(false);
  readonly pdfPhotoMissing = signal(false);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly auth = inject(AuthService);
  private language = inject(LanguageService);
  readonly api = inject(EquipmentAiService);
  private photoEditor = inject(EquipmentPhotoService);
  private productsApi = inject(ProductService);
  readonly seller = inject(SellerProductService);
  private eventsApi = inject(EventsService);
  private cart = inject(CartService);
  readonly mode = this.route.snapshot.data['mode'] as EquipmentAiMode;
  readonly tool = EQUIPMENT_TOOLS.find((t) => t.mode === this.mode)!;
  readonly tools = EQUIPMENT_TOOLS.filter((t) => t.seller === this.tool.seller);
  readonly products = signal<Product[]>([]);
  readonly events = signal<EventItem[]>([]);
  readonly history = signal<AiSession[]>([]);
  readonly result = signal<EquipmentAiResult | null>(null);
  readonly equipmentGroups = computed(() => {
    const result = this.result();
    return (result?.needs || []).map((need) => ({
      ...need,
      offers: result!.offers.filter((offer) => offer.need === need.name),
    }));
  });
  readonly analysisInput = signal<EquipmentAiInput | null>(null);
  readonly analysisOverview = computed(() => {
    const answer = this.result();
    const full = answer?.summary.trim() || '';
    const shortened = full.length > 280;
    const excerpt = shortened ? full.slice(0, 280).replace(/\s+\S*$/, '') + '…' : full;
    return {
      excerpt,
      shortened,
      notes: [...new Set(answer?.warnings.filter((note) => note.trim()) || [])],
      available: answer?.offers.filter((offer) => offer.sufficient).length || 0,
    };
  });
  readonly comparisonOverview = computed(() => {
    const answer = this.result();
    const offers = answer?.offers || [];
    return {
      total: offers.length,
      available: offers.filter((offer) => offer.sufficient).length,
      unavailable: offers.filter((offer) => !offer.sufficient),
      first: offers.find((offer) => offer.sufficient && offer.withinBudget !== false),
      hasPriorities: Boolean(this.analysisInput()?.request.trim()),
      partial: Boolean(answer?.warnings.some((note) => note.includes('The AI response was incomplete.'))),
    };
  });
  analysisText(text: string): string {
    return text.replace(/\bID\s*[:#]?\s*([\w-]+)/gi, (label, id: string) =>
      this.result()?.offers.find((offer) => offer.product.id === id)?.product.name || label,
    );
  }
  private actorId = '';
  private alive = true;
  private photoVersion = 0;
  readonly image = signal('');
  readonly enhanced = signal('');
  readonly qr = signal('');
  readonly assetRentals = signal<Rental[]>([]);
  readonly assetRentalsLoading = signal(false);
  readonly assetRentalsError = signal(false);
  readonly assetReservations = signal<StockReservation[]>([]);
  readonly assetAvailabilityError = signal(false);
  readonly assetId = signal('');
  readonly rentalEdits = signal<
    Record<string, { condition: string; note: string; date: string; confirmed: boolean }>
  >({});
  readonly counts = inventoryCounts;
  readonly productImage = getProductImage;
  readonly paymentSummary = rentalPaymentSummary;
  private assetVersion = 0;
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly modelReady = signal(false);
  readonly modelState = signal<'checking' | 'ready' | 'missing' | 'offline'>('checking');
  get requiredModel() { return this.photoRequired ? environment.equipmentAi.visionModel : environment.equipmentAi.model; }
  photoSettings: PhotoAdjustments = { brightness: 1, contrast: 1, sharpness: 0, plainBackground: false };
  previewDirty = false;
  historySearch = '';
  selected() {
    const id =
      this.mode === 'tracking' ? this.assetId() || this.input.productId : this.input.productId;
    return this.products().find((p) => p.id === id);
  }
  tracking() {
    const product = this.selected();
    return product ? trackingFor(product) : null;
  }
  readonly today = new Date().toLocaleDateString('en-CA');
  readonly availabilityDate = signal(this.today);
  readonly assetDays = computed(() => {
    const p = this.selected(),
      start = this.availabilityDate();
    if (
      !p ||
      p.offerType !== 'rent' ||
      !Number.isFinite(calendarDay(start)) ||
      this.assetAvailabilityError() ||
      this.assetRentalsError()
    )
      return [];
    const counts = inventoryCounts(p);
    const reservations = [
      ...this.assetReservations().filter((r) => r.kind === 'block'),
      ...getStockReservations(
        this.assetRentals().map((r) =>
          r.rentalStatus === 'delivered' && r.endDate <= this.today
            ? { ...r, endDate: nextCalendarDate(start > this.today ? start : this.today, 7) }
            : r,
        ),
        [],
      ),
    ];
    const product = {
      id: p.id!,
      companyId: p.companyId!,
      name: p.name,
      stock: Math.max(0, counts.total - counts.sold - counts.reserved),
      dailyRate: p.dailyRentalPrice,
      salePrice: null,
      deliveryFee: p.deliveryFee || 0,
      minimumDays: 1,
    };
    return Array.from({ length: 7 }, (_, i) => {
      const date = nextCalendarDate(start, i);
      const day = getDailyStock(product, reservations, date);
      return {
        ...day,
        available:
          p.status !== 'active' ||
          (p.availabilityStart && date < p.availabilityStart) ||
          (p.availabilityEnd && date >= p.availabilityEnd)
            ? 0
            : day.available,
      };
    });
  });
  get trackingUrl(): string {
    const p = this.selected();
    return p ? assetTrackingUrl(p, this.document.location.origin) : '';
  }
  get localQrHost(): boolean {
    return ['localhost', '127.0.0.1'].includes(this.document.location.hostname);
  }
  input: EquipmentAiInput = {
    request: '',
    guests: 50,
    quantity: 1,
    offerType: '',
    budget: null,
    startDate: '',
    endDate: '',
    eventId: null,
    productId: '',
    selectedIds: [],
    language: 'en',
  };
  reviewed = false;
  readonly background = signal<PhotoBackground>('original');
  readonly notesOpen = signal(false);
  readonly filtersOpen = signal(false);
  get hasRentalSelection() {
    if (this.mode === 'compare')
      return this.products().some(
        (p) => this.input.selectedIds.includes(p.id || '') && p.offerType === 'rent',
      );
    return !this.tool.seller && this.input.offerType !== 'sale';
  }
  get showProductSelection() {
    return ['seller', 'condition', 'pricing'].includes(this.mode);
  }
  assetInput = '';
  inspectionLocation = '';
  inspectionCondition = 'good';
  inspectionQuantity = 1;
  inspectionNote = '';
  get inspectionValidation() {
    const maximum = this.selected()?.totalQuantity || 0;
    if (!Number.isSafeInteger(Number(this.inspectionQuantity)) || Number(this.inspectionQuantity) < 1)
      return 'Inspected units must be a positive whole number.';
    if (Number(this.inspectionQuantity) > maximum) return 'Inspected units cannot exceed the total units owned.';
    if (!this.inspectionLocation.trim()) return 'Enter the confirmed location.';
    return '';
  }
  inspectionEntries() {
    const query = this.historySearch.trim().toLowerCase();
    return [...(this.tracking()?.inspections || [])]
      .filter(entry => !query || [entry.location, entry.condition, entry.note, entry.at].some(text => text.toLowerCase().includes(query)))
      .sort((a,b) => b.at.localeCompare(a.at));
  }
  constructor() {
    effect(() => {
      const id = this.auth.profile()?.id;
      const allowed = this.tool.seller
        ? this.auth.canManageEquipment()
        : this.auth.canUseCustomerFeatures();
      if (this.actorId && (id !== this.actorId || !allowed))
        untracked(() => {
          this.invalidate();
          this.products.set([]);
          this.events.set([]);
          this.history.set([]);
          this.qr.set('');
          this.pdfUrl.set(null);
          this.assetRentals.set([]);
          this.assetReservations.set([]);
          this.rentalEdits.set({});
          this.assetRentalsLoading.set(false);
          this.assetVersion++;
        });
    });
  }
  path(mode: EquipmentAiMode) {
    return '/ai/' + PATHS[mode];
  }
  get photoRequired() {
    return ['seller', 'enhance', 'condition', 'visual'].includes(this.mode);
  }
  get actionLabel() {
    return {
      recommend: 'Find equipment',
      compare: 'Compare selected offers',
      seller: 'Suggest product details',
      enhance: 'Analyze and enhance photo',
      condition: 'Assess visible condition',
      visual: 'Find similar products',
      pricing: 'Analyze price reference',
      tracking: 'Save inspection',
    }[this.mode];
  }
  async ngOnInit() {
    try {
      await this.auth.ready;
      const user = this.auth.requireAccount(this.tool.seller ? ['equipmentOwner'] : ['customer']);
      this.actorId = user.id;
      if (this.mode !== 'tracking') void this.checkModel();
      this.input.eventId = this.tool.seller
        ? null
        : this.route.snapshot.queryParamMap.get('eventId');
      this.input.productId = this.route.snapshot.queryParamMap.get('productId') || '';
      const labelCompany = this.route.snapshot.queryParamMap.get('companyId');
      this.input.selectedIds = (this.route.snapshot.queryParamMap.get('ids') || '')
        .split(',')
        .filter(Boolean)
        .slice(0, 4);
      this.products.set(
        await firstValueFrom(
          this.tool.seller ? this.seller.getProducts() : this.productsApi.getProducts(),
        ).catch((error) => {
          if (!this.input.productId && ['seller', 'condition', 'enhance'].includes(this.mode)) {
            this.notice.set(
              'Your company products could not be loaded. You can still analyze a new equipment photo.',
            );
            return [];
          }
          throw error;
        }),
      );
      if (this.input.productId && !this.selected())
        throw new Error('This product is not available to your account.');
      if (labelCompany && this.selected()?.companyId !== labelCompany)
        throw new Error('This equipment label does not belong to your company.');
      if (!this.tool.seller) {
        try {
          this.events.set(await firstValueFrom(this.eventsApi.listByUser(user.id)));
        } catch {
          this.events.set([]);
          this.notice.set(
            'Your events could not be loaded. You can analyze equipment without linking an event.',
          );
        }
      }
      if (this.input.eventId && !this.events().some((e) => e.id === this.input.eventId))
        this.input.eventId = null;
      if (this.mode === 'tracking' && !this.input.productId)
        this.input.productId = this.products()[0]?.id || '';
      if (this.input.productId) await this.selectProduct();
      if (this.mode !== 'tracking') await this.loadHistory();
    } catch (e) {
      this.fail(e);
    } finally {
      if (this.actorId && this.auth.profile()?.id !== this.actorId) {
        this.products.set([]);
        this.events.set([]);
        this.history.set([]);
      }
      this.loading.set(false);
    }
  }
  async checkModel() {
    this.modelState.set('checking');
    this.modelReady.set(false);
    try {
      const response = await firstValueFrom(this.api.models());
      this.modelReady.set(response.models.some((m) => m.name === this.requiredModel));
      this.modelState.set(this.modelReady() ? 'ready' : 'missing');
    } catch {
      this.modelReady.set(false);
      this.modelState.set('offline');
    }
  }
  async loadHistory() {
    try {
      const history = await firstValueFrom(this.api.history.mine(this.tool.feature));
      this.ensureActor();
      this.history.set(history);
    } catch {
      this.notice.set('Could not load your AI history. You can still run a new analysis.');
    }
  }
  async choosePhoto(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    const version = ++this.photoVersion;
    this.error.set('');
    this.invalidate();
    this.image.set('');
    this.enhanced.set('');
    try {
      const image = await readEquipmentPhoto(file);
      if (this.alive && version === this.photoVersion) this.image.set(image);
    } catch (e) {
      if (this.alive && version === this.photoVersion) this.fail(e);
    }
  }
  toggle(id: string | undefined, checked: boolean) {
    if (!id) return;
    const set = new Set(this.input.selectedIds);
    if (checked) {
      if (set.size >= 4) {
        this.error.set('Choose at most four products.');
        return;
      }
      set.add(id);
    } else set.delete(id);
    this.input.selectedIds = [...set];
    if (!this.hasRentalSelection) this.clearDates();
    this.invalidate();
  }
  private clearDates() {
    this.input.startDate = '';
    this.input.endDate = '';
  }
  offerTypeChanged() {
    if (this.input.offerType === 'sale') this.clearDates();
    this.invalidate();
  }
  async run() {
    await this.action(async () => {
      this.result.set(null);
      this.enhanced.set('');
      this.reviewed = false;
      this.input.language = this.language.language();
      const source = { ...this.input, selectedIds: [...this.input.selectedIds] };
      const result = await this.api.run(
        this.mode,
        source,
        this.photoRequired ? this.image() : undefined,
      );
      this.ensureActor();
      this.analysisInput.set(source);
      this.result.set(result);
      if (this.mode === 'enhance' && result.photo) {
        this.photoSettings = { ...result.photo };
        this.enhanced.set(
          await this.photoEditor.enhance(this.image(), result.photo, this.background()),
        );
        this.previewDirty = false;
      }
      await this.loadHistory();
    });
  }
  async regeneratePhoto() {
    const photo = this.result()?.photo ? { ...this.photoSettings } : null;
    if (!photo || !this.image()) return;
    this.enhanced.set('');
    await this.action(async () => {
      const enhanced = await this.photoEditor.enhance(this.image(), photo, this.background());
      this.ensureActor();
      this.enhanced.set(enhanced);
    });
  }
  async changeBackground(background: PhotoBackground) {
    this.background.set(background);
    this.enhanced.set('');
    this.error.set('');
    if (this.result()?.photo) await this.regeneratePhoto();
  }
  async saveHistory() {
    const result = this.result();
    if (!result) return;
    await this.action(async () => {
      const source = this.analysisInput();
      if (!source) return;
      await this.api.saveResult(this.mode, source, result, this.actorId);
      this.ensureActor();
      this.result.set({ ...result });
      await this.loadHistory();
    });
  }
  async add(offer: EquipmentOffer) {
    await this.action(async () => {
      if (
        !this.result()?.offers.includes(offer) ||
        !offer.sufficient ||
        offer.product.offerType !== 'sale'
      )
        throw new Error('Run a new analysis before using this offer.');
      const current = await firstValueFrom(this.productsApi.getProduct(offer.product.id!));
      this.ensureActor();
      const inCart = this.cart
        .items()
        .filter((item) => item.productId === current.id && item.offerType !== 'rent')
        .reduce((sum, item) => sum + item.quantity, 0);
      if (current.stockVerified !== true || current.quantity < inCart + offer.quantity)
        throw new Error('The requested quantity is no longer available. Run a new analysis.');
      await this.cart.add(current.id!, offer.quantity, this.analysisInput()?.eventId || null);
      this.notice.set('Product added to your cart.');
    });
  }
  async requirement(offer: EquipmentOffer) {
    const source = this.analysisInput();
    if (!source?.eventId || !this.result()?.offers.includes(offer)) return;
    await this.action(async () => {
      await this.api.addRequirement(source.eventId!, offer);
      this.notice.set('Equipment added to your event requirements.');
    });
  }
  async useDraft(useEnhanced = false) {
    const result = this.result();
    if (!result?.sessionId || !this.reviewed) return;
    if (this.mode === 'pricing' && result.pricing?.suggested == null) return;
    this.ensureActor();
    const photo = useEnhanced ? this.enhanced() : this.mode === 'seller' ? this.image() : '';
    if (useEnhanced && (!photo || this.previewDirty)) return;
    if (photo) this.api.stagePhoto(result.sessionId, this.analysisInput()?.productId || '', photo);
    await this.router.navigate(['/seller/manage-products'], {
      queryParams: {
        aiSession: result.sessionId,
        productId: this.analysisInput()?.productId || null,
      },
    });
  }
  async selectProduct() {
    if (this.mode === 'tracking') this.assetId.set(this.input.productId);
    const version = ++this.assetVersion;
    const product = this.selected();
    this.invalidate();
    this.error.set('');
    this.inspectionQuantity = 1;
    this.inspectionNote = '';
    this.historySearch = '';
    if (!product) {
      this.qr.set('');
      this.assetRentals.set([]);
      this.assetRentalsLoading.set(false);
      return;
    }
    this.input.offerType = product.offerType;
    if (product.offerType === 'sale') this.clearDates();
    this.inspectionLocation = trackingFor(product).location;
    this.pdfUrl.set(null);
    this.pdfPhotoMissing.set(false);
    this.inspectionNote = '';
    this.inspectionQuantity = 1;
    const lastCondition = trackingFor(product).inspections[0]?.condition || product.condition;
    this.inspectionCondition = ['new', 'good', 'used', 'worn'].includes(lastCondition)
      ? lastCondition
      : 'good';
    if (this.mode === 'tracking') {
      this.qr.set('');
      this.assetRentals.set([]);
      this.assetReservations.set([]);
      this.assetAvailabilityError.set(false);
      this.assetRentalsError.set(false);
      this.assetRentalsLoading.set(true);
      const [qr, rentals, reservations] = await Promise.allSettled([
        this.api.qr(product),
        this.api.assetRentals(product.id!),
        this.api.assetReservations(product.id!),
      ]);
      if (!this.alive || version !== this.assetVersion || this.selected()?.id !== product.id)
        return;
      this.ensureActor();
      if (qr.status === 'fulfilled') this.qr.set(qr.value);
      else this.fail(qr.reason);
      if (rentals.status === 'fulfilled') this.assetRentals.set(rentals.value);
      else this.assetRentalsError.set(true);
      if (reservations.status === 'fulfilled') this.assetReservations.set(reservations.value);
      else this.assetAvailabilityError.set(true);
      this.assetRentalsLoading.set(false);
    }
  }
  assetQuantity(rental: Rental): number {
    return rental.items
      .filter((item) => item.productId === this.input.productId)
      .reduce((total, item) => total + item.quantity, 0);
  }
  async findAsset() {
    try {
      const company = await this.seller.ownedCompany();
      const fileMatches = this.products().filter(
        (product) =>
          product.companyId === company.id &&
          trackingFor(product).reportUrl === this.assetInput.trim(),
      );
      if (fileMatches.length > 1)
        throw new Error(
          'This PDF link matches several products. Choose the equipment from the dropdown.',
        );
      const id =
        fileMatches[0]?.id ||
        productFromAssetCode(this.assetInput, company.id, this.document.location.origin);
      if (!this.products().some((p) => p.id === id))
        throw new Error('This equipment label does not belong to your company.');
      this.input.productId = id;
      await this.selectProduct();
    } catch (e) {
      this.fail(e);
    }
  }
  async refreshTracking(): Promise<void> {
    const products = await firstValueFrom(this.seller.getProducts());
    this.ensureActor();
    this.products.set(products);
    await this.selectProduct();
  }
  async reloadTracking(): Promise<void> {
    await this.action(() => this.refreshTracking());
  }
  rentalEdit(id: string) {
    return (
      this.rentalEdits()[id] || { condition: '', note: '', date: this.today, confirmed: false }
    );
  }
  setRentalEdit(
    id: string,
    field: 'condition' | 'note' | 'date' | 'confirmed',
    value: string | boolean,
  ): void {
    this.rentalEdits.update((edits) => ({
      ...edits,
      [id]: { ...this.rentalEdit(id), [field]: value },
    }));
  }
  async recordRental(rental: Rental): Promise<void> {
    const edit = this.rentalEdit(rental.id),
      productId = this.input.productId;
    if (!edit.confirmed || !['good', 'wear', 'damage'].includes(edit.condition)) return;
    await this.action(async () => {
      const condition = edit.condition as 'good' | 'wear' | 'damage';
      if (
        rental.rentalStatus === 'delivered' &&
        (!Number.isFinite(calendarDay(edit.date)) || edit.date > this.today)
      )
        throw new Error('Use an actual return date on or before today.');
      const change =
        rental.rentalStatus === 'delivered'
          ? {
              status: 'returned' as const,
              actualReturnDate: edit.date,
              condition,
              notes: edit.note,
            }
          : { status: 'delivered' as const, condition, notes: edit.note };
      await this.api.recordAssetRental(productId, rental.id, change);
      this.ensureActor();
      this.rentalEdits.update((edits) => {
        const next = { ...edits };
        delete next[rental.id];
        return next;
      });
      await this.refreshTracking();
      if (this.selected()) await this.seller.refreshEquipmentPdf(this.selected()!);
      this.notice.set('Rental status updated. Stock and availability have been refreshed.');
    });
  }
  async copyTrackingLink(): Promise<void> {
    try {
      await this.document.defaultView!.navigator.clipboard.writeText(this.trackingUrl);
      this.notice.set('Tracking link copied.');
    } catch {
      this.notice.set('Open the tracking link below, or copy it from your browser address bar.');
    }
  }
  async preparePdf(): Promise<string | undefined> {
    if (this.pdfBusy() || !this.selected()) return;
    const id = this.input.productId,
      version = this.assetVersion;
    this.pdfBusy.set(true);
    this.pdfUrl.set(null);
    this.pdfPhotoMissing.set(false);
    this.error.set('');
    try {
      this.ensureActor();
      const { data, photoMissing } = await this.pdfStorage.createReport(id);
      this.ensureActor();
      if (version !== this.assetVersion || this.input.productId !== id) return;
      this.pdfUrl.set(this.sanitizer.bypassSecurityTrustUrl(data));
      this.pdfPhotoMissing.set(photoMissing);
      return data;
    } catch (error) {
      this.fail(error);
    } finally {
      this.pdfBusy.set(false);
    }
    return undefined;
  }
  async generatePdfQr(): Promise<void> {
    if (this.busy() || this.pdfBusy() || !this.selected()) return;
    const id = this.input.productId,
      version = this.assetVersion;
    const data = await this.preparePdf();
    if (!data || version !== this.assetVersion || this.input.productId !== id) return;
    await this.action(async () => {
      const url = await this.pdfStorage.publish(id, data);
      this.ensureActor();
      if (version !== this.assetVersion || this.input.productId !== id) return;
      const saved = await this.api.saveEquipmentPdfLink(id, url);
      this.products.update((products) =>
        products.map((product) => (product.id === saved.id ? saved : product)),
      );
      await this.selectProduct();
      this.notice.set(
        'Scan the QR with your phone camera to download the equipment PDF, then open it from your downloads.',
      );
    });
  }
  async inspect() {
    if (!this.reviewed || !this.selected()) return;
    if (this.inspectionValidation) { this.error.set(this.inspectionValidation); return; }
    await this.action(async () => {
      const saved = await this.api.inspect(
        this.input.productId,
        this.inspectionLocation,
        this.inspectionCondition,
        Number(this.inspectionQuantity),
        this.inspectionNote,
      );
      this.products.update((items) => items.map((p) => (p.id === saved.id ? saved : p)));
      this.inspectionNote = '';
      this.reviewed = false;
      this.notice.set('Inspection saved. Order and rental quantities were not changed.');
    });
  }
  summary(session: AiSession) {
    return aiText((session.output as Record<string, unknown>)?.['summary'], 400);
  }
  invalidate(): void {
    this.result.set(null);
    this.analysisInput.set(null);
    this.enhanced.set('');
    this.reviewed = false;
  }
  private ensureActor(): void {
    if (
      !this.alive ||
      this.auth.requireAccount(this.tool.seller ? ['equipmentOwner'] : ['customer']).id !==
        this.actorId
    )
      throw new Error('The account changed. Please try again.');
  }
  ngOnDestroy(): void {
    this.alive = false;
    this.assetVersion++;
    this.photoVersion++;
    this.invalidate();
  }
  private fail(error: unknown) {
    this.error.set(
      error instanceof Error
        ? error.message
        : 'The request failed. Check the local AI service and retry.',
    );
  }
  private async action(work: () => Promise<unknown>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      this.ensureActor();
      await work();
      this.ensureActor();
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }
}
