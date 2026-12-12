import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  inject,
  signal,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { Product, ProductCategory } from '../../marketplace/data-access/marketplace.models';
import { EquipmentAiService } from '../../ai/data-access/equipment-ai.service';
import { EquipmentAiInput, EquipmentAiResult } from '../../ai/data-access/equipment-ai.models';
import { PhotoBackground } from '../../ai/data-access/equipment-photo';
import { EquipmentPhotoService } from '../../ai/data-access/equipment-photo.service';
import { prepareProductPhoto } from '../data-access/product-photo';
import { environment } from '../../../../environments/environment';

export type ProductToolMode = 'seller' | 'enhance' | 'condition' | 'pricing';
export interface ProductAiChange {
  fields?: Partial<Product>;
  specifications?: string;
  photo?: string;
}
interface ToolAnswer {
  result: EquipmentAiResult;
  key: string;
  actor: string;
  photo?: string;
  originalPhoto?: string;
}

@Component({
  selector: 'app-product-ai-tools',
  standalone: false,
  templateUrl: './product-ai-tools.html',
  styleUrl: './product-ai-tools.scss',
})
export class ProductAiTools implements OnChanges, OnDestroy {
  private api = inject(EquipmentAiService);
  private auth = inject(AuthService);
  private language = inject(LanguageService);
  private photoEditor = inject(EquipmentPhotoService);
  @Input() product!: Product;
  @Input() categories: ProductCategory[] = [];
  @Input() specifications = '';
  @Input() photo = '';
  @Input() context = 0;
  @Input() disabled = false;
  @Output() applyChange = new EventEmitter<ProductAiChange>();
  readonly tools: { mode: ProductToolMode; title: string; description: string; action: string }[] =
    [
      {
        mode: 'seller',
        title: 'Seller assistant',
        description:
          'Suggest a name, description, category and visible specifications from your photo.',
        action: 'Suggest product details',
      },
      {
        mode: 'enhance',
        title: 'Product photo enhancer',
        description:
          'Balance lighting, recover shadows and refine detail for a cleaner product photo.',
        action: 'Analyze and enhance photo',
      },
      {
        mode: 'condition',
        title: 'Visible condition check',
        description: 'Assess visible wear before you confirm the product condition.',
        action: 'Assess visible condition',
      },
      {
        mode: 'pricing',
        title: 'Pricing advisor',
        description: 'Use the current form and comparable MockAPI listings to suggest a price.',
        action: 'Analyze price reference',
      },
    ];
  readonly answers = signal<Partial<Record<ProductToolMode, ToolAnswer>>>({});
  readonly errors = signal<Partial<Record<ProductToolMode, string>>>({});
  readonly busy = signal<ProductToolMode | null>(null);
  readonly notice = signal('');
  readonly connection = signal('');
  readonly photoProgress = signal('');
  private readonly approvals = signal<Partial<Record<ProductToolMode, string>>>({});
  background: PhotoBackground = 'original';
  startDate = '';
  endDate = '';
  private version = 0;
  private alive = true;
  ngOnChanges(changes: Record<string, unknown>): void {
    if (changes['context']) {
      this.version++;
      this.answers.set({});
      this.errors.set({});
      this.notice.set('');
      this.approvals.set({});
      this.startDate = this.endDate = '';
    }
  }
  ngOnDestroy(): void {
    this.alive = false;
    this.version++;
  }
  private key(mode: ProductToolMode): string {
    const pricing = mode === 'pricing' ? this.pricingProduct() : this.product;
    return JSON.stringify(
      mode === 'pricing'
        ? [
            this.context,
            this.product.id,
            pricing.name,
            pricing.categoryId,
            pricing.condition,
            this.product.offerType,
            this.product.quantity,
            this.product.salePrice,
            this.product.dailyRentalPrice,
            this.product.weeklyRentalPrice,
            this.product.offerType === 'rent' ? [this.startDate, this.endDate] : [],
          ]
        : [
            this.context,
            this.product.id,
            this.photo,
            this.product.offerType,
            mode === 'enhance' ? this.background : '',
          ],
    );
  }
  pricingProduct(): Product {
    const draft = this.answer('seller')?.result.draft;
    const categoryId =
      this.product.categoryId ||
      draft?.categoryId ||
      (this.categories.length === 1 ? this.categories[0].id : '');
    return { ...this.product, name: this.product.name?.trim() || draft?.name || '', categoryId };
  }
  private appliedValue(mode: ProductToolMode): string {
    if (mode === 'seller')
      return JSON.stringify([
        this.context,
        this.product.id,
        this.photo,
        this.product.name,
        this.product.description,
        this.product.categoryId,
        this.specifications,
      ]);
    if (mode === 'enhance')
      return JSON.stringify([this.context, this.product.id, this.photo, this.background]);
    if (mode === 'condition')
      return JSON.stringify([this.context, this.product.id, this.photo, this.product.condition]);
    return JSON.stringify([
      this.key('pricing'),
      this.product.offerType === 'sale' ? this.product.salePrice : this.product.dailyRentalPrice,
    ]);
  }
  approved(mode: ProductToolMode): boolean {
    return this.approvals()[mode] === this.appliedValue(mode);
  }
  answer(mode: ProductToolMode): ToolAnswer | undefined {
    const answer = this.answers()[mode];
    return answer?.key === this.key(mode) && answer.actor === this.auth.profile()?.id
      ? answer
      : undefined;
  }
  get hasPhoto(): boolean {
    return /^data:image\/(jpeg|png|webp);base64,/.test(this.photo);
  }
  canRun(mode: ProductToolMode): boolean {
    return (
      !this.disabled &&
      !this.busy() &&
      (mode === 'pricing'
        ? !!this.pricingProduct().name?.trim() && !!this.pricingProduct().categoryId
        : this.hasPhoto)
    );
  }
  canApply(mode: ProductToolMode): boolean {
    const answer = this.answer(mode);
    if (!answer || this.busy() || this.disabled || this.approved(mode)) return false;
    if (mode === 'condition')
      return (
        Number(answer.result.confidence) >= 0.5 &&
        ['new', 'good', 'used', 'worn'].includes(answer.result.findings?.[0] || '')
      );
    if (mode === 'pricing') return Number(answer.result.pricing?.suggested) > 0;
    return mode === 'enhance' ? !!answer.photo : !!answer.result.draft;
  }
  async checkConnection(): Promise<void> {
    try {
      const { models } = await firstValueFrom(this.api.models());
      this.connection.set(
        models.some((m) => m.name === environment.equipmentAi.visionModel) &&
          models.some((m) => m.name === environment.equipmentAi.model)
          ? 'Local AI is ready'
          : 'Local AI is not connected',
      );
    } catch {
      this.connection.set('Local AI is not connected');
    }
  }
  private async enhancedPhoto(
    photo: string,
    result: EquipmentAiResult,
    background: PhotoBackground,
  ): Promise<string> {
    const version = this.version;
    const png = await this.photoEditor.enhance(photo, result.photo!, background, (message) => {
      if (this.alive && version === this.version) this.photoProgress.set(message);
    });
    const blob = await (await fetch(png)).blob();
    return prepareProductPhoto(new File([blob], 'enhanced.png', { type: 'image/png' }));
  }
  async changeBackground(background: PhotoBackground): Promise<void> {
    if (this.busy() || this.disabled) return;
    const previous = this.answer('enhance');
    this.background = background;
    if (!previous?.result.photo) return;
    const key = this.key('enhance'),
      version = this.version;
    this.busy.set('enhance');
    this.photoProgress.set('');
    this.errors.update((errors) => ({ ...errors, enhance: '' }));
    try {
      const photo = await this.enhancedPhoto(
        previous.originalPhoto || this.photo,
        previous.result,
        background,
      );
      if (
        !this.alive ||
        version !== this.version ||
        key !== this.key('enhance') ||
        this.auth.requireAccount(['equipmentOwner']).id !== previous.actor
      )
        return;
      this.answers.update((answers) => ({ ...answers, enhance: { ...previous, key, photo } }));
    } catch (error) {
      if (this.alive && version === this.version)
        this.errors.update((errors) => ({
          ...errors,
          enhance: error instanceof Error ? error.message : 'Could not prepare this photo.',
        }));
    } finally {
      if (this.alive) this.busy.set(null);
    }
  }
  async run(mode: ProductToolMode): Promise<void> {
    if (!this.canRun(mode)) return;
    const key = this.key(mode),
      version = this.version;
    const actor = this.auth.requireAccount(['equipmentOwner']).id;
    const product = { ...(mode === 'pricing' ? this.pricingProduct() : this.product) };
    const photo = this.photo;
    const background = this.background;
    const input: EquipmentAiInput = {
      request: '',
      guests: 1,
      quantity: 1,
      offerType: product.offerType,
      budget: null,
      startDate: mode === 'pricing' && product.offerType === 'rent' ? this.startDate : '',
      endDate: mode === 'pricing' && product.offerType === 'rent' ? this.endDate : '',
      eventId: null,
      productId: product.id || '',
      selectedIds: [],
      language: this.language.language(),
    };
    this.busy.set(mode);
    this.photoProgress.set('');
    this.approvals.update((approvals) => ({ ...approvals, [mode]: undefined }));
    this.notice.set('');
    this.errors.update((errors) => ({ ...errors, [mode]: '' }));
    this.answers.update((answers) => ({ ...answers, [mode]: undefined }));
    try {
      const result = await this.api.run(
        mode,
        input,
        mode === 'pricing' ? undefined : photo,
        mode === 'pricing' ? product : undefined,
      );
      let enhanced: string | undefined;
      if (mode === 'enhance' && result.photo)
        enhanced = await this.enhancedPhoto(photo, result, background);
      if (
        !this.alive ||
        version !== this.version ||
        key !== this.key(mode) ||
        this.auth.requireAccount(['equipmentOwner']).id !== actor
      )
        return;
      this.answers.update((answers) => ({
        ...answers,
        [mode]: {
          result,
          key,
          actor,
          photo: enhanced,
          originalPhoto: mode === 'enhance' ? photo : undefined,
        },
      }));
    } catch (error) {
      if (this.alive && version === this.version)
        this.errors.update((errors) => ({
          ...errors,
          [mode]:
            error instanceof Error ? error.message : 'Could not run this tool. Please try again.',
        }));
    } finally {
      if (this.alive) this.busy.set(null);
    }
  }
  apply(mode: ProductToolMode): void {
    if (!this.canApply(mode)) return;
    this.auth.requireAccount(['equipmentOwner']);
    const answer = this.answer(mode)!;
    const previouslyApproved = this.tools
      .filter((tool) => this.approved(tool.mode))
      .map((tool) => tool.mode);
    const result = answer.result;
    let change: ProductAiChange;
    if (mode === 'seller') {
      const draft = result.draft!;
      const details = Object.entries(draft.specifications).map(
        ([key, value]) => `${key}: ${value}`,
      );
      if (draft.keywords.length) details.push('Keywords: ' + draft.keywords.join(', '));
      // Condition and price belong to their own cards; applying a description never replaces them.
      change = {
        fields: {
          name: draft.name,
          description: draft.description,
          ...(draft.categoryId || (this.categories.length === 1 ? this.categories[0].id : '')
            ? { categoryId: draft.categoryId || this.categories[0].id }
            : {}),
        },
        ...(details.length ? { specifications: details.join('\n') } : {}),
      };
    } else if (mode === 'condition') change = { fields: { condition: result.findings![0] } };
    else if (mode === 'pricing')
      change = {
        fields:
          this.product.offerType === 'sale'
            ? { salePrice: result.pricing!.suggested! }
            : { dailyRentalPrice: result.pricing!.suggested! },
      };
    else change = { photo: answer.photo };
    this.applyChange.emit(change);
    if (change.fields) this.product = { ...this.product, ...change.fields };
    if (change.photo) this.photo = change.photo;
    if (change.specifications !== undefined) this.specifications = change.specifications;
    this.answers.update((answers) => ({ ...answers, [mode]: { ...answer, key: this.key(mode) } }));
    this.approvals.update((approvals) => ({ ...approvals, [mode]: this.appliedValue(mode) }));
    if (change.photo) {
      for (const approvedMode of previouslyApproved) {
        const existing = this.answers()[approvedMode];
        if (!existing) continue;
        this.answers.update((answers) => ({
          ...answers,
          [approvedMode]: { ...existing, key: this.key(approvedMode) },
        }));
        this.approvals.update((approvals) => ({
          ...approvals,
          [approvedMode]: this.appliedValue(approvedMode),
        }));
      }
    }
    this.notice.set('Applied to this form. Review your changes and save the product when ready.');
  }
}
