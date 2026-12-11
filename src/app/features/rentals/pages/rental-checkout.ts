import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, firstValueFrom, of, startWith, Subject, switchMap } from 'rxjs';

import { AuthService } from '@core/auth/auth.service';
import { Rental, RentalContractSnapshot, RENTAL_TERMS, RENTAL_TERMS_VERSION } from '../data-access/rental-api.models';
import { calculateRentalQuote } from '../data-access/rental-quote';
import { RentalService } from '../data-access/rental.service';
import { RentalLanguageService } from '../rental-language.service';
import { CartService } from '../../shop/data-access/cart.service';
import { CartItem } from '@core/models/order.model';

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
  private readonly cart = inject(CartService);
  protected readonly locale = inject(RentalLanguageService);
  private readonly reload = new Subject<void>();
  private readonly previewCreatedAt = new Date().toISOString();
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
  protected readonly cartItemId = computed(() => this.query().get('cartItemId'));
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

  protected readonly agreementPreview = computed<Rental | null>(() => {
    const equipment = this.product();
    const quote = this.quote();
    if (!equipment || !quote?.canRent) return null;
    const user = this.currentUser();
    const address = this.addressValue();
    const selection = this.selection();
    const customerName = address.contactName?.trim() || user?.fullName || 'Customer';
    const rentalNumber = 'Draft - assigned on submission';
    const snapshot: RentalContractSnapshot = {
      rentalNumber,
      customer: { id: user?.id ?? 'pending', name: customerName, email: user?.email, phone: user?.phone },
      company: { id: equipment.companyId, name: equipment.companyName || `Company ${equipment.companyId}` },
      items: [{
        productId: equipment.id,
        productName: equipment.name,
        quantity: selection.quantity,
        unitDailyPrice: equipment.dailyRate,
        total: quote.rentalCost,
      }],
      startDate: selection.startDate,
      endDate: selection.endDate,
      rentalDays: quote.days,
      rentalCost: quote.rentalCost,
      deliveryFee: equipment.deliveryFee,
      securityDeposit: quote.deposit,
      totalPrice: quote.total,
      deliveryAddress: { city: address.city?.trim() ?? '', address: address.streetAddress?.trim() ?? '' },
      terms: [...RENTAL_TERMS],
    };
    return {
      id: 'preview',
      rentalNumber,
      userId: user?.id ?? 'pending',
      companyId: equipment.companyId,
      eventId: this.eventId(),
      items: snapshot.items,
      startDate: selection.startDate,
      endDate: selection.endDate,
      actualReturnDate: null,
      rentalDays: quote.days,
      rentalCost: quote.rentalCost,
      deliveryFee: equipment.deliveryFee,
      securityDeposit: quote.deposit,
      totalPrice: quote.total,
      rentalStatus: 'pending',
      payment: { status: 'pending', isMock: true, paidAmount: 0 },
      depositStatus: 'pending',
      contract: {
        accepted: false,
        termsVersion: RENTAL_TERMS_VERSION,
        status: 'awaiting-company-signature',
        createdAt: this.previewCreatedAt,
        completedAt: null,
        snapshot,
        customerSignature: null,
        companySignature: null,
      },
      deliveryAddress: {
        contactName: customerName,
        city: address.city?.trim() ?? '',
        streetAddress: address.streetAddress?.trim() ?? '',
      },
      conditionBefore: {},
      conditionAfter: {},
      statusHistory: [],
      createdAt: this.previewCreatedAt,
    };
  });

  protected readonly address = new FormGroup({
    contactName: new FormControl('', { nonNullable: true, validators: Validators.required }),
    city: new FormControl('', { nonNullable: true, validators: Validators.required }),
    streetAddress: new FormControl('', { nonNullable: true, validators: Validators.required }),
  });
  protected readonly addressValue = toSignal(
    this.address.valueChanges.pipe(startWith(this.address.getRawValue())),
    { initialValue: this.address.getRawValue() },
  );
  protected readonly isLoggedIn = this.auth.isLoggedIn;
  protected readonly currentUser = computed(() => this.auth.profile());
  protected readonly acceptedTerms = signal(false);
  protected readonly confirmedSignature = signal(false);
  protected readonly customerSignature = signal<string | null>(null);
  protected readonly rentalTerms = RENTAL_TERMS;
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

  protected setCustomerSignature(signature: string | null): void {
    this.customerSignature.set(signature);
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
    if (!this.customerSignature() || !this.confirmedSignature()) {
      this.error.set('Draw your signature and confirm that you reviewed the agreement.');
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
      const cartItem = this.cartItemId() ? this.cart.items().find(item => item.id === this.cartItemId()) : undefined;
      if (this.cartItemId() && (!cartItem || cartItem.offerType !== 'rent' || cartItem.productId !== product.id
        || cartItem.startDate !== selection.startDate || cartItem.endDate !== selection.endDate
        || cartItem.quantity !== selection.quantity || (cartItem.eventId || null) !== (eventId || null))) {
        this.error.set('Your rental cart changed. Return to your cart and review it again.');
        return;
      }
      const saved = await firstValueFrom(this.rentals.createRental({
        ...selection,
        productId: product.id,
        userId,
        eventId,
        deliveryAddress,
        acceptedTermsVersion: this.termsVersion,
        customerName: deliveryAddress.contactName,
        customerSignatureImage: this.customerSignature() ?? undefined,
        expectedTotal: quote.total,
        checkoutKey: cartItem?.id,
      }));
      this.submitted.set(saved);
      if (cartItem) await this.finishCartCheckout(cartItem);
      else await this.router.navigate(['/rentals/orders', saved.id, 'confirmation']);
    } catch (error) {
      this.error.set(error instanceof Error && !(error instanceof HttpErrorResponse)
        ? error.message
        : 'Could not submit the request. Please try again.');
    } finally {
      this.submitting.set(false);
    }
  }

  protected async finishCartCheckout(item?: CartItem): Promise<void> {
    const saved = this.submitted();
    if (!saved) return;
    this.error.set('');
    try {
      const target = item || this.cart.items().find(line => line.id === this.cartItemId());
      if (target) await this.cart.remove(target);
      await this.router.navigate(['/rentals/orders', saved.id, 'confirmation']);
    } catch {
      this.error.set('Your rental request was saved, but the cart could not be updated. Retry updating the cart without sending another request.');
    }
  }
}
