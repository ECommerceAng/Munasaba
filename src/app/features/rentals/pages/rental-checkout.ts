import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, firstValueFrom, of, startWith, Subject, switchMap } from 'rxjs';

import { AuthService } from '@core/auth/auth.service';
import { Rental, RENTAL_TERMS_VERSION } from '../data-access/rental-api.models';
import { calculateRentalQuote } from '../data-access/rental-quote';
import { RentalService } from '../data-access/rental.service';
import { RentalLanguageService } from '../rental-language.service';

@Component({
  selector: 'app-rental-checkout',
  standalone: false,
  templateUrl: './rental-checkout.html',
  styleUrl: './rental-details.scss',
})
export class RentalCheckout {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly rentals = inject(RentalService);
  protected readonly locale = inject(RentalLanguageService);
  private readonly reload = new Subject<void>();
  private readonly query = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  protected readonly productState = toSignal(
    this.route.paramMap.pipe(switchMap(params => this.rentals.loadProduct(params.get('productId')).pipe(
      startWith(undefined),
      catchError(() => of('error' as const)),
    ))),
  );
  protected readonly product = computed(() => {
    const product = this.productState();
    return product === 'error' ? null : product;
  });
  protected readonly selection = computed(() => ({
    startDate: this.query().get('startDate') ?? '',
    endDate: this.query().get('endDate') ?? '',
    quantity: Number(this.query().get('quantity')),
  }));
  protected readonly eventId = computed(() => this.query().get('eventId'));
  protected readonly reservations = toSignal(
    this.reload.pipe(
      startWith(undefined),
      switchMap(() => this.rentals.loadReservations().pipe(
        startWith(undefined),
        catchError(() => of(null)),
      )),
    ),
  );
  protected readonly quote = computed(() => {
    const product = this.product();
    const reservations = this.reservations();
    const selection = this.selection();
    return product && reservations
      ? calculateRentalQuote(product, reservations, selection, selection.quantity)
      : null;
  });

  protected readonly address = new FormGroup({
    contactName: new FormControl('', { nonNullable: true, validators: Validators.required }),
    city: new FormControl('', { nonNullable: true, validators: Validators.required }),
    streetAddress: new FormControl('', { nonNullable: true, validators: Validators.required }),
  });
  protected readonly isLoggedIn = this.auth.isLoggedIn;
  protected readonly acceptedTerms = signal(false);
  protected readonly termsVersion = RENTAL_TERMS_VERSION;
  protected readonly submitting = signal(false);
  protected readonly error = signal('');
  protected readonly submitted = signal<Rental | null>(null);

  constructor() {
    void this.auth.ready.then(() => {
      const user = this.auth.profile();
      const saved = user?.addresses?.find(a => a.isDefault) || user?.addresses?.[0];
      this.address.patchValue({contactName: user?.fullName || '', city: saved?.city || '', streetAddress: saved?.street || ''});
    });
  }

  protected retry(): void {
    this.reload.next();
  }

  protected async submit(): Promise<void> {
    const product = this.product();
    const quote = this.quote();
    if (!product || !quote?.canRent || this.submitting() || this.submitted()) return;
    this.error.set('');
    if (!this.acceptedTerms()) {
      this.error.set('Please accept the rental terms before submitting the request.');
      return;
    }
    const rawAddress = this.address.getRawValue();
    const deliveryAddress = {
      contactName: rawAddress.contactName.trim(),
      city: rawAddress.city.trim(),
      streetAddress: rawAddress.streetAddress.trim(),
    };
    this.address.markAllAsTouched();
    if (!deliveryAddress.contactName || !deliveryAddress.city || !deliveryAddress.streetAddress) {
      this.error.set('Enter the contact name, city, and delivery address.');
      return;
    }
    const selection = this.selection();
    const eventId = this.eventId();
    this.submitting.set(true);
    try {
      await this.auth.ready;
      const profile = this.auth.profile();
      const signedIn = this.auth.isLoggedIn();
      const userId = profile?.role === 'customer' ? profile.id : undefined;
      if (!userId) {
        this.error.set(signedIn
          ? 'Your account is not linked to a customer profile in the team API.'
          : 'Sign in with your customer account.');
        return;
      }
      const saved = await firstValueFrom(this.rentals.createRental({
        ...selection,
        productId: product.id,
        userId,
        eventId,
        deliveryAddress,
        acceptedTermsVersion: this.termsVersion,
        expectedTotal: quote.total,
      }));
      this.submitted.set(saved);
      await this.router.navigate(['/rentals/orders', saved.id, 'confirmation'], {

      });
    } catch (error) {
      this.error.set(error instanceof Error && !(error instanceof HttpErrorResponse)
        ? error.message
        : 'Could not submit the request. Please try again.');
    } finally {
      this.submitting.set(false);
    }
  }
}
