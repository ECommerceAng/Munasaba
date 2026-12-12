import { Component, computed, effect, EventEmitter, inject, Input, OnDestroy, Output, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { LanguageService } from '../../core/i18n/language.service';
import { CartService } from '../../features/shop/data-access/cart.service';
import { RentalService } from '../../features/rentals/data-access/rental.service';
import { calculateRentalQuote, calendarDay, nextCalendarDate, RentalPeriod, RentalProduct, StockReservation } from '../../features/rentals/data-access/rental-quote';

interface AvailabilityDay extends RentalPeriod {
  day: number;
  available: number | null;
  canRent: boolean;
  selectable: boolean;
  state: 'available' | 'insufficient' | 'unavailable';
}

function monthStart(date: string): string { return date.slice(0, 7) + '-01'; }
function shiftMonth(date: string, offset: number): string {
  const value = new Date(date + 'T00:00:00Z');
  value.setUTCMonth(value.getUTCMonth() + offset, 1);
  return value.toISOString().slice(0, 10);
}

@Component({
  selector: 'app-rental-availability',
  standalone: false,
  templateUrl: './rental-availability.html',
  styleUrl: './rental-availability.scss',
})
export class RentalAvailability implements OnDestroy {
  private api = inject(RentalService);
  private cart = inject(CartService);
  private language = inject(LanguageService);
  private id = signal('');
  private requestedQuantity = signal(1);
  private product = signal<RentalProduct | null>(null);
  private reservations = signal<StockReservation[]>([]);
  private version = 0;
  readonly today = new Date().toLocaleDateString('en-CA');
  readonly month = signal(monthStart(this.today));
  readonly selectedDate = signal('');
  readonly selectedEndDate = signal('');
  readonly choosingEnd = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly selectionNotice = signal('');
  readonly minimumDays = computed(() => this.product()?.minimumDays || 1);
  readonly days = computed(() => this.selectedDate() && this.selectedEndDate()
    ? Math.max(0, calendarDay(this.selectedEndDate()) - calendarDay(this.selectedDate())) : 0);
  readonly validQuantity = computed(() => Number.isSafeInteger(this.requestedQuantity()) && this.requestedQuantity() > 0);
  private readonly calendarQuantity = computed(() => this.validQuantity() ? this.requestedQuantity() : 1);
  readonly canGoBack = computed(() => this.month() > monthStart(this.today));
  readonly canGoNext = computed(() => !this.product()?.availabilityEnd || (this.choosingEnd()
    ? shiftMonth(this.month(), 1) <= this.product()!.availabilityEnd!
    : shiftMonth(this.month(), 1) < this.product()!.availabilityEnd!));
  readonly monthLabel = computed(() => new Intl.DateTimeFormat(this.language.language() === 'ar' ? 'ar-JO' : 'en', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(this.month() + 'T00:00:00Z')));
  readonly weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  readonly leadingDays = computed(() => Array.from({ length: new Date(this.month() + 'T00:00:00Z').getUTCDay() }));
  private readonly allReservations = computed<StockReservation[]>(() => {
    const product = this.product();
    if (!product) return [];
    return [...this.reservations(), ...this.cart.items()
      .filter(item => item.offerType === 'rent' && item.productId === product.id && item.startDate && item.endDate)
      .map(item => ({ productId: product.id, companyId: product.companyId, startDate: item.startDate!, endDate: item.endDate!, quantity: item.quantity, kind: 'rental' as const }))];
  });
  readonly selectionQuote = computed(() => {
    const product = this.product();
    return product && !this.loading() && !this.error() && this.validQuantity()
      ? calculateRentalQuote(product, this.allReservations(), { startDate: this.selectedDate(), endDate: this.selectedEndDate() }, this.requestedQuantity()) : null;
  });
  readonly selectionAvailable = computed(() => this.selectedDate() >= this.today && this.selectionQuote()?.canRent === true);
  @Output() periodSelected = new EventEmitter<RentalPeriod>();
  @Input() allowInsufficientStockSelection = false;

  @Input() set productId(value: string) {
    if (value === this.id()) return;
    this.id.set(value);
    this.month.set(monthStart(this.today));
    this.selectedDate.set('');
    this.selectedEndDate.set('');
    this.choosingEnd.set(false);
    void this.refresh();
  }
  @Input() set quantity(value: number) { this.requestedQuantity.set(Number(value)); }
  @Input() set selectedStart(value: string) {
    if (value === this.selectedDate()) return;
    this.selectedDate.set(value || '');
    this.choosingEnd.set(!!value && !this.selectedEndDate());
    if (value) this.moveTo(value);
  }
  @Input() set selectedEnd(value: string) {
    this.selectedEndDate.set(value || '');
    this.choosingEnd.set(!!this.selectedDate() && !value);
  }

  constructor() {
    effect(() => {
      const product = this.product();
      const startDate = this.selectedDate();
      const endDate = this.selectedEndDate();
      if (!product || !startDate || this.loading() || this.error()) return;
      const quantity = this.calendarQuantity();
      const reservations = this.allReservations();
      const startQuote = startDate >= this.today
        ? calculateRentalQuote(product, reservations, { startDate, endDate: nextCalendarDate(startDate, product.minimumDays) }, quantity) : null;
      const fullQuote = endDate
        ? calculateRentalQuote(product, reservations, { startDate, endDate }, quantity) : startQuote;
      // The rental advisor uses a valid date range even when the current supplier has too little stock.
      if (startDate >= this.today && fullQuote && (fullQuote.canRent || this.allowInsufficientStockSelection)) return;
      untracked(() => {
        this.selectionNotice.set('The requested quantity is not available throughout these dates. Please select another available period.');
        this.selectedEndDate.set('');
        if (!startQuote || (!startQuote.canRent && !this.allowInsufficientStockSelection)) this.selectedDate.set('');
        this.choosingEnd.set(!!this.selectedDate());
        this.periodSelected.emit({ startDate: this.selectedDate(), endDate: '' });
      });
    });
  }

  readonly rows = computed<AvailabilityDay[]>(() => {
    const product = this.product();
    if (!product || this.loading() || this.error()) return [];
    const quantity = this.calendarQuantity();
    const monthDays = calendarDay(shiftMonth(this.month(), 1)) - calendarDay(this.month());
    return Array.from({ length: monthDays }, (_, index) => {
      const date = nextCalendarDate(this.month(), index);
      const startDate = this.choosingEnd() ? this.selectedDate() : date;
      const endDate = this.choosingEnd() ? date : nextCalendarDate(date, this.minimumDays());
      const quote = calculateRentalQuote(product, this.allReservations(), { startDate, endDate }, quantity);
      // A closed maintenance period is distinct from stock already rented by customers.
      const blocked = product.stock > 0 && calculateRentalQuote(product, this.reservations().filter(item => item.kind === 'block'), { startDate, endDate }, 1)?.available === 0;
      const unavailable = startDate < this.today || !quote || blocked;
      const canRent = !unavailable && quote.canRent;
      return { startDate: date, endDate, day: index + 1, available: unavailable ? null : quote.available, canRent,
        selectable: !unavailable && (canRent || this.allowInsufficientStockSelection),
        state: unavailable ? 'unavailable' : quote.canRent ? 'available' : 'insufficient' };
    });
  });

  moveTo(date: string): void {
    if (Number.isFinite(calendarDay(date)) && date >= this.today) this.month.set(monthStart(date));
  }
  move(offset: number): void {
    const target = shiftMonth(this.month(), offset);
    if (target >= monthStart(this.today) && (offset < 0 || this.canGoNext())) this.month.set(target);
  }
  status(day: AvailabilityDay): string {
    return day.state === 'available' ? 'Available' : day.state === 'insufficient' ? 'Not enough units' : 'Day unavailable';
  }
  dayLabel(day: AvailabilityDay): string {
    return `${day.startDate} · ${this.language.translate(this.status(day))}` +
      (day.available == null ? '' : ` · ${this.language.translate('Available units')}: ${day.available}`) +
      (day.selectable ? ` · ${this.language.translate(this.choosingEnd() ? 'Select return date' : 'Select start date')}` : '');
  }
  pick(row: AvailabilityDay): void {
    // Re-read availability so stale day objects cannot select an invalid range.
    if (!this.rows().find(day => day.startDate === row.startDate)?.selectable) return;
    this.selectionNotice.set('');
    if (this.choosingEnd()) {
      this.selectedEndDate.set(row.startDate);
      this.choosingEnd.set(false);
      this.periodSelected.emit({ startDate: this.selectedDate(), endDate: row.startDate });
    } else {
      this.selectedDate.set(row.startDate);
      this.selectedEndDate.set('');
      this.choosingEnd.set(true);
      this.periodSelected.emit({ startDate: row.startDate, endDate: '' });
    }
  }
  clearSelection(): void {
    this.selectionNotice.set('');
    this.selectedDate.set(''); this.selectedEndDate.set(''); this.choosingEnd.set(false);
    this.periodSelected.emit({ startDate: '', endDate: '' });
  }
  inRange(date: string): boolean { return !!this.selectedEndDate() && date > this.selectedDate() && date < this.selectedEndDate(); }
  async refresh(): Promise<void> {
    const version = ++this.version;
    const id = this.id();
    this.loading.set(true);
    this.error.set('');
    this.product.set(null);
    this.reservations.set([]);
    try {
      const [product, reservations] = await Promise.all([
        firstValueFrom(this.api.loadProduct(id)), firstValueFrom(this.api.loadReservations()),
      ]);
      if (version !== this.version) return;
      if (!product) throw new Error('This item is not available for rental.');
      this.product.set(product);
      this.reservations.set(reservations);
      if (!this.selectedDate() && product.availabilityStart && this.month() < monthStart(product.availabilityStart)) this.month.set(monthStart(product.availabilityStart));
    } catch (error) {
      if (version === this.version) this.error.set(error instanceof Error ? error.message : 'Could not load rental availability. Please refresh your cart.');
    } finally { if (version === this.version) this.loading.set(false); }
  }
  ngOnDestroy(): void { this.version++; }
}
