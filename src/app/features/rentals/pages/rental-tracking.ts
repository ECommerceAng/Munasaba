import { SandboxPaymentDialog } from '@shared/components/sandbox-payment-dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal, ViewChild } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SharedModule } from '@shared/shared-module';
import { AuthService } from '@core/auth/auth.service';
import { combineLatest, firstValueFrom, from, startWith, Subject, switchMap } from 'rxjs';

import { newestRentalsFirst, Rental, RentalPaymentPhase, RENTAL_TERMS_VERSION } from '../data-access/rental-api.models';
import { lateFeeFor, rentalPaymentSummary } from '../data-access/rental-payment';
import { RentalService } from '../data-access/rental.service';
import { rentalStatusLabel } from './rental-status';
import { RentalLanguageService } from '../rental-language.service';
import { RentalLanguageToggle } from '../rental-language-toggle';
import { RentalTranslatePipe } from '../rental-translate.pipe';
import { RentalAgreementDocument } from '../components/rental-agreement-document';
import { RentalSignaturePad } from '../components/rental-signature-pad';

@Component({
  selector: 'app-rental-tracking',
  imports: [SandboxPaymentDialog, SharedModule, RouterLink, RentalLanguageToggle, RentalTranslatePipe, RentalAgreementDocument, RentalSignaturePad],
  templateUrl: './rental-tracking.html',
  styleUrl: './rental-details.scss',
})
export class RentalTracking {
  @ViewChild(SandboxPaymentDialog) paymentDialog!: SandboxPaymentDialog;
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly rentals = inject(RentalService);
  protected readonly locale = inject(RentalLanguageService);
  private readonly reload = new Subject<void>();
  protected readonly view = this.route.snapshot.data['view'];
  protected readonly isDemo = signal(false);
  protected readonly orders = signal<Rental[]>([]);
  protected readonly order = signal<Rental | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly label = rentalStatusLabel;
  protected tone(status: string): string {
    if (['returned', 'completed', 'delivered', 'active'].includes(status)) return 'success';
    if (['rejected', 'cancelled', 'overdue'].includes(status)) return 'danger';
    if (['approved', 'signed', 'paid'].includes(status)) return 'info';
    return '';
  }
  protected readonly lateFee = lateFeeFor;
  protected readonly paymentSummary = rentalPaymentSummary;
  protected readonly paying = signal(false);
  protected readonly paymentError = signal('');
  protected readonly agreementError = signal('');
  protected readonly savingAgreement = signal(false);
  protected readonly acceptedCurrentTerms = signal(false);
  protected readonly customerSignature = signal<string | null>(null);

  constructor() {
    combineLatest([this.route.paramMap, this.route.queryParamMap, this.reload.pipe(startWith(undefined))]).pipe(
      switchMap(([params, query]) => {
        const demo = false;
        this.isDemo.set(demo);
        this.loading.set(true);
        this.error.set('');
        this.paymentError.set('');
        this.order.set(null);
        this.orders.set([]);
        return from(this.load(params.get('id'), demo));
      }),
      takeUntilDestroyed(),
    ).subscribe(result => {
      this.order.set(result.order ?? null);
      this.orders.set(newestRentalsFirst(result.orders ?? []));
      this.error.set(result.error ?? '');
      this.loading.set(false);
    });
  }

  protected refresh(): void {
    this.reload.next();
  }

  protected setCustomerSignature(signature: string | null): void {
    this.customerSignature.set(signature);
  }

  protected async signAgreement(rental: Rental): Promise<void> {
    if (this.savingAgreement() || !this.acceptedCurrentTerms() || !this.customerSignature()) return;
    this.savingAgreement.set(true);
    this.agreementError.set('');
    try {
      const saved = await firstValueFrom(this.rentals.signCustomerAgreement(
        rental.id,
        this.customerSignature()!,
        RENTAL_TERMS_VERSION,
      ));
      this.order.set(saved);
    } catch (error) {
      this.agreementError.set(error instanceof Error && !(error instanceof HttpErrorResponse)
        ? error.message
        : 'Could not save the customer signature. Please try again.');
    } finally {
      this.savingAgreement.set(false);
    }
  }

  protected async pay(rental: Rental, phase: RentalPaymentPhase): Promise<void> {
    if (this.paying() || rentalPaymentSummary(rental).action !== phase) return;
    this.paying.set(true);
    this.paymentError.set('');
    try {
      await this.paymentDialog.open(rentalPaymentSummary(rental).outstanding, async () => {
      const saved = await firstValueFrom(this.rentals.recordMockPayment(rental.id, rental.userId, phase));
      if (this.order()?.id === rental.id) this.order.set(saved);
      });
    } catch (error) {
      this.paymentError.set(error instanceof Error && !(error instanceof HttpErrorResponse)
        ? error.message
        : 'Could not record the demo payment. Please try again.');
    } finally {
      this.paying.set(false);
    }
  }

  protected async cancel(rental: Rental): Promise<void> {
    if (this.paying()) return;
    this.paying.set(true); this.paymentError.set('');
    try { this.order.set(await firstValueFrom(this.rentals.cancelRental(rental.id))); }
    catch (e) { this.paymentError.set(e instanceof Error ? e.message : 'Could not cancel this rental.'); }
    finally { this.paying.set(false); }
  }

  private async load(id: string | null, demo: boolean): Promise<{
    order?: Rental;
    orders?: Rental[];
    error?: string;
  }> {
    try {
      await this.auth.ready;
      const profile = this.auth.profile();
      const userId = profile?.role === 'customer' ? profile.id : undefined;
      if (!userId) return { error: 'Sign in with a linked customer account, or open the demo rentals list.' };
      if (!id) return { orders: await firstValueFrom(this.rentals.listRentals({ userId })) };
      const order = await firstValueFrom(this.rentals.getRental(id));
      return order.userId === userId ? { order } : { error: 'This request is not available to this account.' };
    } catch {
      return { error: 'Could not load rental requests. Reload the page to try again.' };
    }
  }
}
