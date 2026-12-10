import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SharedModule } from '@shared/shared-module';
import { AuthService } from '@core/auth/auth.service';
import { firstValueFrom, forkJoin } from 'rxjs';

import { Rental, RentalEquipmentCondition, RentalStatusChange } from '../data-access/rental-api.models';
import { calendarDay, getDailyStock, nextCalendarDate, RentalProduct, StockReservation } from '../data-access/rental-quote';
import { RentalService } from '../data-access/rental.service';
import { lateFeeFor, rentalPaymentSummary } from '../data-access/rental-payment';
import { rentalStatusLabel } from './rental-status';
import { RentalLanguageService } from '../rental-language.service';
import { RentalLanguageToggle } from '../rental-language-toggle';
import { RentalTranslatePipe } from '../rental-translate.pipe';
import { RentalAgreementDocument } from '../components/rental-agreement-document';
import { RentalSignaturePad } from '../components/rental-signature-pad';

@Component({
  selector: 'app-rental-management',
  imports: [SharedModule, RouterLink, RentalLanguageToggle, RentalTranslatePipe, RentalAgreementDocument, RentalSignaturePad],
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
  protected readonly isDemo = false;
  protected readonly isCalendar = this.route.snapshot.data['calendar'] === true;
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly actionError = signal('');
  protected readonly busy = signal<string | null>(null);
  protected readonly returnDates = signal<Record<string, string>>({});
  protected readonly agreementReviewed = signal<Record<string, boolean>>({});
  protected readonly companySignatures = signal<Record<string, string | null>>({});
  protected readonly deliveryConditions = signal<Record<string, string>>({});
  protected readonly deliveryNotes = signal<Record<string, string>>({});
  protected readonly returnConditions = signal<Record<string, string>>({});
  protected readonly returnNotes = signal<Record<string, string>>({});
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
      const companyId = isApprovedEquipmentOwner && profile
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

  protected async approveAgreement(order: Rental): Promise<void> {
    const signature = this.companySignatures()[order.id];
    if (!this.agreementReviewed()[order.id] || !signature) {
      this.actionError.set('Review the agreement, confirm it, and draw the company signature first.');
      return;
    }
    await this.changeStatus(order, { status: 'approved', companySignatureImage: signature });
  }

  protected setAgreementReviewed(id: string, checked: boolean): void {
    this.agreementReviewed.update(values => ({ ...values, [id]: checked }));
  }

  protected setCompanySignature(id: string, signature: string | null): void {
    this.companySignatures.update(values => ({ ...values, [id]: signature }));
  }

  protected setCondition(kind: 'delivery' | 'return', id: string, value: string): void {
    const target = kind === 'delivery' ? this.deliveryConditions : this.returnConditions;
    target.update(values => ({ ...values, [id]: value }));
  }

  protected conditionValue(value: string): RentalEquipmentCondition {
    return value === 'wear' || value === 'damage' ? value : 'good';
  }

  protected setConditionNotes(kind: 'delivery' | 'return', id: string, value: string): void {
    const target = kind === 'delivery' ? this.deliveryNotes : this.returnNotes;
    target.update(values => ({ ...values, [id]: value }));
  }

  protected setReturnDate(id: string, date: string): void {
    this.returnDates.update(dates => ({ ...dates, [id]: date }));
  }
}
