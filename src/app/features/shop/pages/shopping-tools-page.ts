import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { SharedModule } from '@shared/shared-module';
import { RfqsApiService } from '@core/api/rfqs-api.service';
import { ShoppingAi } from '../components/shopping-ai';
import { QuoteCandidate } from '../data-access/shopping-ai.service';

@Component({
  selector: 'app-shopping-tools-page',
  standalone: true,
  imports: [SharedModule, ShoppingAi],
  templateUrl: './shopping-tools-page.html',
})
export class ShoppingToolsPage {
  readonly mode: 'shopping' | 'analysis' =
    inject(ActivatedRoute).snapshot.data['mode'] || 'shopping';
  private readonly rfqs = inject(RfqsApiService);
  readonly available = signal<QuoteCandidate[]>([]);
  readonly chosen = signal<QuoteCandidate[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  constructor() {
    if (this.mode === 'analysis') void this.load();
  }
  async load() {
    this.loading.set(true);
    this.error.set('');
    this.chosen.set([]);
    try {
      const quotes = await this.rfqs.mine(false);
      this.available.set(
        quotes
          .filter(
            (q) =>
              q.status === 'quoted' &&
              q.quote &&
              q.quote.expiresOn >= new Date().toLocaleDateString('en-CA'),
          )
          .map((q) => ({
            id: q.id,
            supplier: `${q.productName} — ${q.companyId}`,
            total: q.quote!.unitPrice * q.quantity + q.quote!.deliveryFee,
            terms: `Quantity: ${q.quantity}. Valid until: ${q.quote!.expiresOn}. ${q.quote!.note}`,
          })),
      );
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'تعذر تحميل العروض.');
    } finally {
      this.loading.set(false);
    }
  }
  choose(offer: QuoteCandidate, checked: boolean) {
    this.chosen.update((items) =>
      checked
        ? [...items.filter((i) => i.id !== offer.id), offer].slice(0, 20)
        : items.filter((i) => i.id !== offer.id),
    );
  }
}
