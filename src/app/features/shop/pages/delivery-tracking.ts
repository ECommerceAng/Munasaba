import { Component, computed, effect, inject, OnDestroy, signal, untracked } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { OrdersApiService } from '@core/api/orders-api.service';
import { RentalService } from '../../rentals/data-access/rental.service';
import { DeliveryTracking, rentalDelivery, saleDelivery } from '../data-access/delivery-tracking.model';

@Component({ selector: 'app-delivery-tracking', standalone: false, templateUrl: './delivery-tracking.html', styleUrl: './delivery-tracking.scss' })
export class DeliveryTrackingPage implements OnDestroy {
  private auth = inject(AuthService);
  private orders = inject(OrdersApiService);
  private rentals = inject(RentalService);
  private route = inject(ActivatedRoute);
  private params = toSignal(this.route.paramMap, { initialValue: this.route.snapshot.paramMap });
  private query = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  private data = signal<DeliveryTracking[]>([]);
  private owner = signal('');
  private version = 0;
  readonly loading = signal(false);
  readonly saleError = signal('');
  readonly rentalError = signal('');
  readonly filter = signal('all');
  readonly id = computed(() => this.params().get('id'));
  readonly kind = computed(() => this.query().get('type') || 'sale');
  readonly deliveries = computed(() => this.auth.canUseCustomerFeatures() && this.auth.profile()?.id === this.owner() ? this.data() : []);
  readonly filtered = computed(() => this.deliveries().filter(d => this.filter() === 'all' || d.kind === this.filter()));
  readonly selected = computed(() => this.deliveries().find(d => d.id === this.id() && d.kind === this.kind()));
  readonly selectedError = computed(() => this.kind() === 'rental' ? this.rentalError() : this.saleError());

  constructor() {
    effect(() => {
      const user = this.auth.profile();
      const allowed = this.auth.canUseCustomerFeatures();
      untracked(() => {
        if (allowed && user?.id) void this.refresh();
        else { this.version++; this.data.set([]); this.owner.set(''); this.loading.set(false); }
      });
    });
  }
  async refresh(): Promise<void> {
    const version = ++this.version;
    this.data.set([]); this.saleError.set(''); this.rentalError.set(''); this.loading.set(true);
    try {
      await this.auth.ready;
      if (version !== this.version) return;
      const user = this.auth.requireAccount(['customer']); this.owner.set(user.id);
      const results = await Promise.allSettled([this.orders.mine(), firstValueFrom(this.rentals.listRentals({ userId: user.id }))]);
      if (version !== this.version || !this.auth.canUseCustomerFeatures() || this.auth.profile()?.id !== user.id) return;
      const deliveries: DeliveryTracking[] = [];
      if (results[0].status === 'fulfilled') deliveries.push(...results[0].value.filter(o => o.userId === user.id).map(saleDelivery));
      else this.saleError.set('Could not load purchase deliveries. Please refresh.');
      if (results[1].status === 'fulfilled') deliveries.push(...results[1].value.filter(r => r.userId === user.id).map(rentalDelivery));
      else this.rentalError.set('Could not load rental deliveries. Please refresh.');
      this.data.set(deliveries.sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0)));
    } catch { if (version === this.version) this.saleError.set('An active customer account is required.'); }
    finally { if (version === this.version) this.loading.set(false); }
  }
  closed(delivery: DeliveryTracking): boolean { return ['cancelled', 'rejected'].includes(delivery.status); }
  stepIndex(delivery: DeliveryTracking): number { return delivery.steps.findIndex(step => step.status === delivery.status); }
  stepDone(delivery: DeliveryTracking, index: number): boolean { return index <= this.stepIndex(delivery); }
  currentStep(delivery: DeliveryTracking): string | null { return delivery.steps[this.stepIndex(delivery)]?.label ?? null; }
  stepDate(delivery: DeliveryTracking, status: string): string | null {
    return this.validDate(delivery.history.find(h => h.status === status)?.at);
  }
  validDate(value: string | null | undefined): string | null { return value && Number.isFinite(Date.parse(value)) ? value : null; }
  ngOnDestroy(): void { this.version++; }
}
