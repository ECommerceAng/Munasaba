import { Component, Input, OnChanges, OnDestroy, effect, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { AiSessionsApiService } from '@core/api/ai-sessions-api.service';
import { SharedModule } from '@shared/shared-module';
import { AiSession } from '../data-access/event.model';

interface AnalysisNode { label: string; text?: string; money?: number; image?: string; children?: AnalysisNode[]; }
const TITLES: Record<string, string> = {
  'event-designer': 'AI Designer', 'room-scanner': 'Room Scanner', 'budget-planner': 'Budget planner',
  'equipment-recommendation': 'Equipment recommendations', 'smart-offer-comparison': 'Smart offer comparison',
  'visual-product-search': 'Visual product search', 'schedule-generator': 'Schedule', feasibility: 'Feasibility',
  'layout-optimizer': 'Layout', 'risk-planner': 'Risks', sustainability: 'Sustainability',
};

@Component({ selector: 'app-event-ai-history', standalone: true, imports: [SharedModule],
  templateUrl: './event-ai-history.html', styleUrl: './event-ai-history.scss' })
export class EventAiHistory implements OnChanges, OnDestroy {
  @Input({ required: true }) eventId = '';
  private readonly api = inject(AiSessionsApiService);
  private readonly auth = inject(AuthService);
  readonly analyses = signal<AiSession[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly selected = signal<AiSession | null>(null);
  readonly details = signal<AnalysisNode[]>([]);
  readonly request = signal<AnalysisNode[]>([]);
  readonly schedule = signal<{ title: string; startTime: string; endTime: string; speaker: string }[]>([]);
  private version = 0;
  private actor: string | undefined;
  constructor() {
    effect(() => {
      const actor = this.auth.profile()?.id;
      if (this.actor !== undefined && actor !== this.actor) {
        this.version++;
        this.analyses.set([]); this.selected.set(null); this.details.set([]); this.request.set([]); this.schedule.set([]); this.loading.set(false);
        this.error.set('The account changed. Please try again.');
      }
    });
  }
  ngOnChanges(): void { void this.load(); }
  ngOnDestroy(): void { this.version++; }
  async load(): Promise<void> {
    const version = ++this.version;
    this.actor = this.auth.profile()?.id;
    this.analyses.set([]); this.selected.set(null); this.details.set([]); this.request.set([]); this.schedule.set([]); this.error.set(''); this.loading.set(true);
    try {
      const records = await firstValueFrom(this.api.forEvent(this.eventId));
      if (version === this.version && this.actor === this.auth.profile()?.id) this.analyses.set(records);
    } catch {
      if (version === this.version) this.error.set('Could not load saved analyses. Please try again.');
    } finally { if (version === this.version) this.loading.set(false); }
  }
  title(item: AiSession): string { return TITLES[item.featureType] || 'AI analysis'; }
  summary(item: AiSession): string {
    const output = item.output as Record<string, unknown> | null;
    return this.text(output?.['summary'] || output?.['explanation'] || '');
  }
  open(item: AiSession): void {
    this.selected.set(item);
    const output = item.output as Record<string, unknown> | null;
    const slots = Array.isArray(output?.['slots']) ? output!['slots'] as unknown[] : [];
    this.schedule.set(slots.filter((slot): slot is Record<string, unknown> => !!slot && typeof slot === 'object').map(slot => ({
      title: this.text(slot['title'] || 'Activity'), startTime: this.text(slot['startTime'] || ''),
      endTime: this.text(slot['endTime'] || ''), speaker: this.text(slot['speaker'] || ''),
    })));
    this.details.set(this.nodes(output ? Object.fromEntries(Object.entries(output).filter(([key]) => !['summary', 'slots'].includes(key))) : {}));
    this.request.set(this.nodes(item.input));
  }
  private text(value: unknown): string {
    return typeof value === 'string' ? value.replace(/\b(?:[A-Z]{3}-)?[0-9a-f]{8}-[0-9a-f-]{27,}\b/gi, 'Saved record') : String(value);
  }
  private nodes(value: unknown, depth = 0): AnalysisNode[] {
    if (depth > 7 || !value || typeof value !== 'object') return [];
    const entries = Array.isArray(value) ? value.map((item, index) => [String(index + 1), item] as const) : Object.entries(value);
    return entries.flatMap(([key, item]): AnalysisNode[] => {
      if (item == null || item === '' || /^(id|.*Ids?|model|modelName|processingTimeMs|sessionId|createdAt|updatedAt|dataReferences|categoryId|companyId)$/i.test(key)) return [];
      const title = item && typeof item === 'object' ? item as Record<string, unknown> : null;
      const label = /^\d+$/.test(key) ? title ? this.text(title['name'] || title['title'] || title['action'] || 'Suggestion') : '' : key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ').replace(/^./, s => s.toUpperCase());
      if (typeof item === 'object') {
        if (key === 'product' && 'name' in item) return [{ label: 'Product', text: this.text(item.name) }];
        const children = this.nodes(item, depth + 1);
        return children.length ? [{ label, children }] : [];
      }
      if (typeof item === 'string' && /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=\s]+$/i.test(item)) return [{ label, image: item }];
      if (typeof item === 'string' && /^(?:data:|blob:)/i.test(item)) return [];
      if (typeof item === 'number' && /^(?:total|totalPayable|price|unitPrice|suggested|median|salePrice|dailyRentalPrice|delivery|deliveryFee|deposit|estimate|budget|limit|minimumNeeded|savesJod|.*Jod)$/i.test(key)) return [{ label, money: item }];
      return [{ label, text: typeof item === 'boolean' ? item ? 'Yes' : 'No' : this.text(item) }];
    });
  }
}
