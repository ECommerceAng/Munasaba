import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SharedModule } from '@shared/shared-module';
import { AuthService } from '@core/auth/auth.service';
import { firstValueFrom, forkJoin } from 'rxjs';

import { Rental, RentalStatusChange } from '../data-access/rental-api.models';
import { calendarDay, getDailyStock, nextCalendarDate, RentalProduct, StockReservation } from '../data-access/rental-quote';
import { RentalService } from '../data-access/rental.service';
import { lateFeeFor, rentalPaymentSummary } from '../data-access/rental-payment';
import { rentalStatusLabel } from './rental-status';
import { RentalLanguageService } from '../rental-language.service';
import { RentalLanguageToggle } from '../rental-language-toggle';
import { RentalTranslatePipe } from '../rental-translate.pipe';

@Component({
  selector: 'app-rental-management',
  imports: [SharedModule, RouterLink, RentalLanguageToggle, RentalTranslatePipe],
  templateUrl: './rental-management.html',
  styleUrl: './rental-details.scss',
})
export class RentalManagement {
  private readonly route = inject(ActivatedRoute);
  private readonly rentals = inject(RentalService);
  private readonly auth = inject(AuthService);
  protected readonly locale = inject(RentalLanguageService);
  private readonly companyId = signal('');
  private readonly reservations = signal<StockReservation[]>([]);
  protected readonly isDemo = this.route.snapshot.data['demo'] === true;
  protected readonly isCalendar = this.route.snapshot.data['calendar'] === true;
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly actionError = signal('');
  protected readonly busy = signal<string | null>(null);
  protected readonly returnDates = signal<Record<string, string>>({});
  protected readonly orders = signal<Rental[]>([]);
  protected readonly weekStart = signal('2026-12-18');
  protected readonly products = signal<RentalProduct[]>([]);
  protected readonly selectedProduct = signal('');
  protected readonly product = computed(() => this.products().find(product => product.id === this.selectedProduct()));
  protected readonly days = computed(() => {
    const product = this.product();
    const start = this.weekStart();
    if (!product || !Number.isFinite(calendarDay(start))) return [];
    return Array.from({ length: 7 }, (_, index) =>
      getDailyStock(product, this.reservations(), nextCalendarDate(start, index)),
    );
  });
  protected readonly label = rentalStatusLabel;
  protected readonly lateFee = lateFeeFor;
  protected readonly paymentSummary = rentalPaymentSummary;

  constructor() {
    void this.refresh();
  }

  protected async refresh(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      await this.auth.ready;
      const profile = this.auth.profile();
      const isApprovedEquipmentOwner = profile?.role === 'equipmentOwner' &&
        (profile.status === 'approved' || profile.status === 'active');
      const companyId = this.isDemo ? '1' : isApprovedEquipmentOwner && profile
        ? await firstValueFrom(this.rentals.findEquipmentCompanyId(profile.id))
        : undefined;
      if (!companyId) {
        this.error.set('Sign in with an approved equipment company account.');
        return;
      }
      this.companyId.set(companyId);
      if (this.isCalendar) {
        const { reservations, products } = await firstValueFrom(forkJoin({
          reservations: this.rentals.loadReservations(),
          products: this.rentals.loadCompanyProducts(companyId),
        }));
        this.reservations.set(reservations);
        this.products.set(products);
        if (!products.some(product => product.id === this.selectedProduct())) {
          this.selectedProduct.set(products[0]?.id ?? '');
        }
      } else {
        this.orders.set(await firstValueFrom(this.rentals.listRentals({ companyId })));
      }
    } catch {
      this.error.set('Could not load company data.');
    } finally {
      this.loading.set(false);
    }
  }

  protected async changeStatus(order: Rental, change: RentalStatusChange): Promise<void> {
    if (this.busy() || !this.companyId()) return;
    this.busy.set(order.id);
    this.actionError.set('');
    try {
      const saved = await firstValueFrom(this.rentals.updateRentalStatus(order.id, this.companyId(), change));
      this.orders.update(orders => orders.map(item => item.id === saved.id ? saved : item));
    } catch (error) {
      this.actionError.set(error instanceof Error && !(error instanceof HttpErrorResponse)
        ? error.message
        : 'Could not update the request. Please try again.');
    } finally {
      this.busy.set(null);
    }
  }

  protected setReturnDate(id: string, date: string): void {
    this.returnDates.update(dates => ({ ...dates, [id]: date }));
  }
}
