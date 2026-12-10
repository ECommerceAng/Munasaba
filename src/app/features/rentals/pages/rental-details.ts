import { AuthService } from '@core/auth/auth.service';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, map, of, startWith, Subject, switchMap } from 'rxjs';
import { CartService } from '../../shop/data-access/cart.service';

import {
  calculateRentalQuote,
  comparePurchaseAndRental,
  RentalPeriod,
  StockReservation,
  suggestMultiCompanyRental,
  suggestRentalAlternatives,
} from '../data-access/rental-quote';
import { RentalService } from '../data-access/rental.service';
import { RentalLanguageService } from '../rental-language.service';

type ReservationState =
  | { status: 'loading' }
  | { status: 'ready'; bookings: StockReservation[] }
  | { status: 'error' };

@Component({
  selector: 'app-rental-details',
  standalone: false,
  templateUrl: './rental-details.html',
  styleUrl: './rental-details.scss',
})
export class RentalDetails {
  protected readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly rentalService = inject(RentalService);
  private readonly cart = inject(CartService);
  private readonly router = inject(Router);
  protected readonly adding = signal(false);
  protected readonly cartError = signal('');
  protected readonly locale = inject(RentalLanguageService);
  protected readonly productState = toSignal(
    this.route.paramMap.pipe(switchMap(params => this.rentalService.loadProduct(params.get('productId')).pipe(
      startWith(undefined),
      catchError(() => of('error' as const)),
    ))),
  );
  protected readonly product = computed(() => {
    const product = this.productState();
    return product === 'error' ? null : product;
  });
  private readonly catalogState = toSignal(
    this.rentalService.loadRentableProducts().pipe(
      startWith(undefined),
      catchError(() => of('error' as const)),
    ),
  );
  private readonly retryReservations = new Subject<void>();
  private readonly loadingState: ReservationState = { status: 'loading' };
  protected readonly reservations = toSignal(
    this.retryReservations.pipe(
      startWith(undefined),
      switchMap(() =>
        this.rentalService.loadReservations().pipe(
          map((bookings): ReservationState => ({ status: 'ready', bookings })),
          startWith(this.loadingState),
          catchError(() => of<ReservationState>({ status: 'error' })),
        ),
      ),
    ),
    { initialValue: this.loadingState },
  );
  protected readonly form = new FormGroup({
    startDate: new FormControl(this.route.snapshot.queryParamMap.get('startDate') ?? '', {
      nonNullable: true,
      validators: Validators.required,
    }),
    endDate: new FormControl(this.route.snapshot.queryParamMap.get('endDate') ?? '', {
      nonNullable: true,
      validators: Validators.required,
    }),
    quantity: new FormControl<number | null>(Number(this.route.snapshot.queryParamMap.get('quantity') ?? 5), [
      Validators.required, Validators.min(1),
    ]),
  });

  protected readonly selection = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), {
    initialValue: this.form.getRawValue(),
  });
  protected readonly quote = computed(() => {
    const product = this.product();
    const reservations = this.reservations();
    const values = this.selection();
    return product && reservations.status === 'ready'
      ? calculateRentalQuote(product, reservations.bookings, values, values.quantity)
      : null;
  });
  protected readonly showComparison = signal(false);
  protected readonly comparison = computed(() => {
    const product = this.product();
    const quote = this.quote();
    const { quantity } = this.selection();
    return product && quote && quantity !== null ? comparePurchaseAndRental(product, quote, quantity) : null;
  });
  protected readonly alternatives = computed(() => {
    if (this.quote()?.canRent !== false) return null;
    const product = this.product();
    const reservations = this.reservations();
    return product && reservations.status === 'ready'
      ? suggestRentalAlternatives(product, reservations.bookings, this.selection())
      : null;
  });
  protected readonly multiCompanyPlan = computed(() => {
    const product = this.product();
    const reservations = this.reservations();
    const catalog = this.catalogState();
    if (!product || reservations.status !== 'ready' || !Array.isArray(catalog)) return null;
    return suggestMultiCompanyRental(product, catalog, reservations.bookings, this.selection());
  });

  protected useAlternativesPeriod(period: RentalPeriod): void {
    this.form.patchValue(period);
  }

  protected useAlternativesQuantity(quantity: number): void {
    this.form.controls.quantity.setValue(quantity);
  }

  protected reloadReservations(): void {
    this.retryReservations.next();
  }

  protected async addToCart(): Promise<void> {
    const product = this.product();
    const selection = this.selection();
    if (!product || !this.quote()?.canRent || this.adding() || selection.quantity === null) return;
    this.adding.set(true);
    this.cartError.set('');
    try {
      await this.cart.addRental(product.id, selection.quantity, selection, this.route.snapshot.queryParamMap.get('eventId'));
      await this.router.navigate(['/shop/cart']);
    } catch (error) {
      this.cartError.set(error instanceof Error ? error.message : 'Could not save your rental cart. Please try again.');
    } finally { this.adding.set(false); }
  }
}
