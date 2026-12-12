import { Component, computed, ElementRef, inject, OnInit, signal, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { BundleBookingRequest, MarketplacePackage, PackagesApiService } from '@core/api/packages-api.service';
import { CartService } from '../../shop/data-access/cart.service';
import { ProductService } from '../../marketplace/data-access/product.service';
import { MemberFiveDataService } from '../../services/data-access/member-five-data.service';
import { TeamEvent } from '../../services/data-access/team-api.model';
@Component({
  selector: 'app-packages',
  standalone: false,
  templateUrl: './packages.html',
  styleUrl: './page.scss',
})
export class PackagesPage implements OnInit {
  @ViewChild('bundleDialog') private bundleDialog?: ElementRef<HTMLDialogElement>;
  private api = inject(PackagesApiService);
  readonly auth = inject(AuthService);
  private cart = inject(CartService);
  private catalog = inject(ProductService);
  private eventData = inject(MemberFiveDataService);
  private router = inject(Router);
  private readonly activatedRoute = inject(ActivatedRoute);
  readonly selectedId = this.activatedRoute.snapshot.paramMap.get('id');
  items = signal<MarketplacePackage[]>([]);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly selectedBundle = signal<MarketplacePackage | null>(null);
  readonly success = signal('');
  readonly userEvents = signal<TeamEvent[]>([]);
  readonly selectedEventId = signal('');
  readonly today = new Date().toLocaleDateString('en-CA');
  request: BundleBookingRequest = { eventType: '', bookingDate: '', startTime: '16:00', endTime: '23:00', guestsCount: 100, location: '', notes: '' };
  private readonly searchText = signal('');
  readonly page = signal(1);
  readonly pageSize = 6;
  get query(): string { return this.searchText(); }
  set query(value: string) { this.searchText.set(value); this.page.set(1); }
  readonly filtered = computed(() => {
    const query = this.searchText().trim().toLowerCase();
    return this.items().filter(p => (!this.selectedId || p.id === this.selectedId) &&
      (!query || [p.name, p.description, p.company].join(' ').toLowerCase().includes(query)));
  });
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filtered().length / this.pageSize)));
  readonly currentPage = computed(() => Math.min(this.page(), this.pageCount()));
  async ngOnInit() {
    const eventId = this.activatedRoute.snapshot.queryParamMap.get('eventId') || '';
    try {
      const eventLoad = this.loadEvents(eventId);
      this.items.set(await this.api.list());
      await eventLoad;
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not load packages.');
    } finally {
      this.loading.set(false);
    }
  }

  private async loadEvents(preferredId = ''): Promise<void> {
    try {
      await this.auth.ready;
      const uid = this.auth.firebaseUser()?.uid;
      if (!uid || this.auth.profile()?.role !== 'customer') return;
      const context = await this.eventData.getSignedInUser(uid);
      const events = await this.eventData.getUserEvents(context.user.id);
      this.userEvents.set(events);
      const event = events.find((candidate) => String(candidate.id) === preferredId) ?? this.nearestUpcomingEvent(events);
      if (event) this.applyEvent(event);
    } catch {
      // Packages remain browsable if event data is temporarily unavailable.
    }
  }

  private nearestUpcomingEvent(events: TeamEvent[]): TeamEvent | undefined {
    const today = new Date().toLocaleDateString('en-CA');
    const eligible = events.filter((event) => !['completed', 'cancelled'].includes(event.status) && (event.endDate || event.startDate) >= today);
    return [...eligible].sort((a, b) => {
      return a.startDate.localeCompare(b.startDate);
    })[0];
  }

  applyEvent(event: TeamEvent | undefined): void {
    this.selectedEventId.set(event ? String(event.id) : '');
    if (!event) {
      this.request = { ...this.request, eventId: null };
      return;
    }
    const location = event.location ?? {};
    const address = typeof location['address'] === 'string' ? location['address'].trim() : '';
    const city = typeof location['city'] === 'string' ? location['city'].trim() : '';
    const slot = [...(event.schedule ?? [])].filter((item) => item.startTime && item.endTime)
      .sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
    this.request = {
      ...this.request,
      eventId: String(event.id),
      eventType: this.eventTypeLabel(event.eventType),
      bookingDate: event.startDate,
      startTime: slot?.startTime ?? this.request.startTime,
      endTime: slot?.endTime ?? this.request.endTime,
      guestsCount: event.guestsCount,
      location: [address, city].filter(Boolean).join(', ') || this.request.location,
    };
  }

  onEventChange(eventId: string): void {
    this.applyEvent(this.userEvents().find((event) => String(event.id) === String(eventId)));
  }

  private eventTypeLabel(value: string): string {
    const labels: Record<string, string> = {
      wedding: 'Wedding / Reception', birthday: 'Birthday', graduation: 'Graduation',
      conference: 'Corporate event', meeting: 'Corporate event', exhibition: 'Other', other: 'Other',
    };
    return labels[value.trim().toLowerCase()] ?? value;
  }
  get visible() {
    return this.selectedId ? this.filtered() : this.filtered().slice((this.currentPage() - 1) * this.pageSize, this.currentPage() * this.pageSize);
  }
  changePage(page: number): void {
    if (page < 1 || page > this.pageCount()) return;
    this.page.set(page);
    document.getElementById('package-results')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }
  route(p: MarketplacePackage) {
    return p.kind === 'venue' ? '/venues' : p.kind === 'catering' ? '/catering' : '/services';
  }
  async add(p: MarketplacePackage) {
    if (!this.auth.canUseCustomerFeatures()) {
      await this.router.navigate(['/account/login'], {
        queryParams: { returnUrl: '/packages/' + p.id },
      });
      return;
    }
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const current = await firstValueFrom(this.catalog.getProducts());
      const cart = this.cart.items().map((i) => ({ ...i }));
      for (const item of p.products.filter((i) => i.product.offerType === 'sale')) {
        const product = current.find((q) => q.id === item.product.id && q.offerType === 'sale');
        const total =
          cart.filter((i) => i.productId === item.product.id).reduce((n, i) => n + i.quantity, 0) +
          item.quantity;
        if (
          !product ||
          product.stockVerified === false ||
          total > product.quantity ||
          product.salePrice <= 0
        )
          throw new Error('An item is no longer available in the requested quantity.');
        const existing = cart.find((i) => i.offerType !== 'rent' && i.productId === product.id && !i.eventId);
        if (existing) existing.quantity += item.quantity;
        else cart.push({ productId: product.id!, quantity: item.quantity, eventId: null });
      }
      await this.cart.save(cart);
      await this.router.navigate(['/shop/cart']);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not add the collection.');
    } finally {
      this.busy.set(false);
    }
  }
  async requestBundle(p: MarketplacePackage) {
    if (this.busy()) return;
    this.error.set('');
    this.success.set('');
    if (!this.auth.canUseCustomerFeatures()) {
      await this.router.navigate(['/account/login'], { queryParams: { returnUrl: '/packages/' + p.id } });
      return;
    }
    this.request = { ...this.request, eventType: this.request.eventType || 'Wedding / Reception' };
    this.selectedBundle.set(p);
    this.bundleDialog?.nativeElement.showModal?.();
  }
  closeBundle(): void {
    if (this.busy()) return;
    this.bundleDialog?.nativeElement.close?.();
    this.selectedBundle.set(null);
  }
  async submitBundle() {
    const bundle = this.selectedBundle();
    if (!bundle || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.success.set('');
    try {
      await this.api.requestBundle(bundle.id, this.request);
      this.success.set(`Your request for ${bundle.name} was sent to ${bundle.company}. It includes every service and equipment item in this package.`);
      this.bundleDialog?.nativeElement.close?.();
      this.selectedBundle.set(null);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not send this package request.');
    } finally {
      this.busy.set(false);
    }
  }
}
