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
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { ProductService } from '../../marketplace/data-access/product.service';
import { Product } from '../../marketplace/data-access/marketplace.models';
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
} from '../data-access/equipment-ai.models';
import { enhanceEquipmentPhoto, readEquipmentPhoto } from '../data-access/equipment-photo';
import { environment } from '../../../../environments/environment';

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
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly auth = inject(AuthService);
  private language = inject(LanguageService);
  readonly api = inject(EquipmentAiService);
  private productsApi = inject(ProductService);
  private seller = inject(SellerProductService);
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
  private actorId = '';
  private alive = true;
  private photoVersion = 0;
  readonly image = signal('');
  readonly enhanced = signal('');
  readonly qr = signal('');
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
    return this.products().find((p) => p.id === this.input.productId);
  }
  tracking() {
    const product = this.selected();
    return product ? trackingFor(product) : null;
  }
  readonly today = new Date().toLocaleDateString('en-CA');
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
  cleanBackground = false;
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
        });
    });
  }
  path(mode: EquipmentAiMode) {
    return '/ai/' + PATHS[mode];
  }
  get photoRequired() {
    return ['seller', 'enhance', 'condition', 'visual'].includes(this.mode);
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
      await this.loadHistory();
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
          await enhanceEquipmentPhoto(this.image(), result.photo, this.cleanBackground),
        );
        this.previewDirty = false;
      }
      await this.loadHistory();
    });
  }
  async regeneratePhoto() {
    const photo = this.result()?.photo ? { ...this.photoSettings } : null;
    if (!photo || !this.image()) return;
    await this.action(async () => {
      const enhanced = await enhanceEquipmentPhoto(this.image(), photo, this.cleanBackground);
      this.ensureActor();
      this.enhanced.set(enhanced);
      this.previewDirty = false;
    });
  }
  async resetPhotoSettings() {
    const photo = this.result()?.photo;
    if (!photo) return;
    this.photoSettings = { ...photo };
    this.cleanBackground = false;
    this.previewDirty = true;
    await this.regeneratePhoto();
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
    const product = this.selected();
    this.invalidate();
    this.error.set('');
    this.inspectionQuantity = 1;
    this.inspectionNote = '';
    this.historySearch = '';
    if (!product) {
      this.qr.set('');
      return;
    }
    this.input.offerType = product.offerType;
    this.inspectionLocation = trackingFor(product).location;
    this.inspectionCondition = ['new', 'good', 'used', 'worn'].includes(product.condition)
      ? product.condition
      : 'good';
    if (this.mode === 'tracking') {
      this.qr.set('');
      const qr = await this.api.qr(product);
      if (this.alive && this.selected()?.id === product.id) this.qr.set(qr);
    }
  }
  async findAsset() {
    try {
      const company = await this.seller.ownedCompany();
      const id = productFromAssetCode(this.assetInput, company.id);
      if (!this.products().some((p) => p.id === id))
        throw new Error('This equipment label does not belong to your company.');
      this.input.productId = id;
      await this.selectProduct();
    } catch (e) {
      this.fail(e);
    }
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
