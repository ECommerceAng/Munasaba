import { Component, inject, OnInit, signal } from '@angular/core';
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
export class EquipmentAiPage implements OnInit {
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
  readonly image = signal('');
  readonly enhanced = signal('');
  readonly qr = signal('');
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly modelReady = signal(false);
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
        ),
      );
      if (this.input.productId && !this.selected())
        throw new Error('This product is not available to your account.');
      if (!this.tool.seller)
        this.events.set(await firstValueFrom(this.eventsApi.listByUser(user.id)));
      if (this.input.eventId && !this.events().some((e) => e.id === this.input.eventId))
        this.input.eventId = null;
      if (this.mode === 'tracking' && !this.input.productId)
        this.input.productId = this.products()[0]?.id || '';
      if (this.input.productId) await this.selectProduct();
      void this.checkModel();
      await this.loadHistory();
    } catch (e) {
      this.fail(e);
    } finally {
      this.loading.set(false);
    }
  }
  async checkModel() {
    try {
      const response = await firstValueFrom(this.api.models());
      const required = this.photoRequired
        ? environment.equipmentAi.visionModel
        : environment.equipmentAi.model;
      this.modelReady.set(response.models.some((m) => m.name === required));
    } catch {
      this.modelReady.set(false);
    }
  }
  async loadHistory() {
    try {
      this.history.set(await firstValueFrom(this.api.history.mine(this.tool.feature)));
    } catch {
      this.notice.set('Could not load your AI history. You can still run a new analysis.');
    }
  }
  async choosePhoto(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.error.set('');
    this.result.set(null);
    this.image.set('');
    this.enhanced.set('');
    try {
      this.image.set(await readEquipmentPhoto(file));
    } catch (e) {
      this.fail(e);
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
  }
  async run() {
    await this.action(async () => {
      this.result.set(null);
      this.enhanced.set('');
      this.reviewed = false;
      this.input.language = this.language.language();
      const result = await this.api.run(
        this.mode,
        { ...this.input },
        this.photoRequired ? this.image() : undefined,
      );
      this.result.set(result);
      if (this.mode === 'enhance' && result.photo)
        this.enhanced.set(
          await enhanceEquipmentPhoto(this.image(), result.photo, this.cleanBackground),
        );
      await this.loadHistory();
    });
  }
  async regeneratePhoto() {
    const photo = this.result()?.photo;
    if (!photo || !this.image()) return;
    await this.action(async () =>
      this.enhanced.set(await enhanceEquipmentPhoto(this.image(), photo, this.cleanBackground)),
    );
  }
  async saveHistory() {
    const result = this.result();
    if (!result) return;
    await this.action(async () => {
      await this.api.saveResult(this.mode, this.input, result);
      this.result.set({ ...result });
      await this.loadHistory();
    });
  }
  async add(offer: EquipmentOffer) {
    await this.action(async () => {
      await this.cart.add(offer.product.id!, offer.quantity, this.input.eventId);
      this.notice.set('Product added to your cart.');
    });
  }
  async requirement(offer: EquipmentOffer) {
    if (!this.input.eventId) return;
    await this.action(async () => {
      await this.api.addRequirement(this.input.eventId!, offer);
      this.notice.set('Equipment added to your event requirements.');
    });
  }
  async useDraft() {
    const result = this.result();
    if (!result?.sessionId || !this.reviewed) return;
    await this.router.navigate(['/seller/manage-products'], {
      queryParams: { aiSession: result.sessionId, productId: this.input.productId || null },
    });
  }
  async selectProduct() {
    const product = this.selected();
    this.result.set(null);
    this.reviewed = false;
    this.error.set('');
    if (!product) {
      this.qr.set('');
      return;
    }
    this.input.offerType = product.offerType;
    this.inspectionLocation = trackingFor(product).location;
    this.inspectionCondition = product.condition || 'good';
    if (this.mode === 'tracking') this.qr.set(await this.api.qr(product));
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
      await work();
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set(false);
    }
  }
}
