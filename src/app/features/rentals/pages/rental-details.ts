import { AuthService } from '@core/auth/auth.service';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, map, of, startWith, Subject, switchMap } from 'rxjs';
import { CartService } from '../../shop/data-access/cart.service';

import { ProductService } from '../../marketplace/data-access/product.service';
import { RentalAiContext, RentalAiService, RentalAvailabilityAiContext } from '../data-access/rental-ai.service';
import {
  compareAvailableEquipmentOffers,
  calculateRentalQuote,
  EquipmentCostOffer,
  PurchaseOfferForComparison,
  RentalOfferForComparison,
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

type PriceRecommendation =
  | { kind: 'purchase' | 'rental' | 'equal'; purchase: EquipmentCostOffer; rental: EquipmentCostOffer; difference: number }
  | { kind: 'purchase-only'; purchase: EquipmentCostOffer; rental: null; difference: 0 }
  | { kind: 'rental-only'; purchase: null; rental: EquipmentCostOffer; difference: 0 }
  | null;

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
  private readonly productService = inject(ProductService);
  protected readonly locale = inject(RentalLanguageService);
  private readonly rentalAi = inject(RentalAiService);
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
  protected readonly marketplaceProductsState = toSignal(
    this.productService.getProducts().pipe(
      startWith(undefined),
      catchError(() => of('error' as const)),
    ),
  );
  protected readonly catalogState = toSignal(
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
  protected readonly offerComparisons = computed(() => {
    const equipment = this.product();
    const marketplaceProducts = this.marketplaceProductsState();
    const rentalCatalog = this.catalogState();
    const reservations = this.reservations();
    if (!equipment || !Array.isArray(marketplaceProducts) || !Array.isArray(rentalCatalog) ||
        reservations.status !== 'ready' || !this.quote()) return null;

    const purchaseOffers: PurchaseOfferForComparison[] = marketplaceProducts
      .filter(product => product.offerType === 'sale' && !!product.id && !!product.companyId && product.stockVerified !== false)
      .map(product => ({
        id: product.id!,
        companyId: product.companyId!,
        companyName: product.company || `Company ${product.companyId}`,
        name: product.name,
        categoryId: product.categoryId,
        salePrice: Number(product.salePrice),
        availableQuantity: Number(product.quantity ?? 0),
        deliveryFee: Number(product.deliveryFee ?? 0),
      }));
    const companyByProductId = new Map(marketplaceProducts
      .filter(product => !!product.id)
      .map(product => [product.id!, product.company || `Company ${product.companyId ?? ''}`]));
    const rentalOffers: RentalOfferForComparison[] = rentalCatalog.map(product => ({
      ...product,
      companyName: companyByProductId.get(product.id) || `Company ${product.companyId}`,
    }));
    return compareAvailableEquipmentOffers(
      equipment,
      purchaseOffers,
      rentalOffers,
      reservations.bookings,
      this.selection(),
    );
  });
  protected readonly recommendedOffer = computed(() =>
    this.offerComparisons()?.find(offer => offer.recommended) ?? null,
  );
  protected readonly bestPurchaseOffer = computed(() =>
    this.offerComparisons()?.find(offer => offer.offerType === 'purchase') ?? null,
  );
  protected readonly bestRentalOffer = computed(() =>
    this.offerComparisons()?.find(offer => offer.offerType === 'rental') ?? null,
  );
  protected readonly priceRecommendation = computed<PriceRecommendation>(() => {
    const offers = this.offerComparisons();
    if (!offers) return null;
    const purchase = this.bestPurchaseOffer();
    const rental = this.bestRentalOffer();
    if (purchase && rental) {
      return {
        kind: purchase.totalCost < rental.totalCost ? 'purchase' : purchase.totalCost > rental.totalCost ? 'rental' : 'equal',
        purchase,
        rental,
        difference: Math.round(Math.abs(purchase.totalCost - rental.totalCost) * 1000) / 1000,
      };
    }
    if (purchase) return { kind: 'purchase-only', purchase, rental: null, difference: 0 };
    if (rental) return { kind: 'rental-only', purchase: null, rental, difference: 0 };
    return null;
  });
  protected readonly canCompareBuyRent = computed(() => {
    const comparison = this.priceRecommendation();
    return !!comparison && ['purchase', 'rental', 'equal'].includes(comparison.kind);
  });
  protected readonly aiLoading = signal(false);
  protected readonly chatOpen = signal(false);
  private readonly aiResponseState = signal<{ key: string; answer: string } | null>(null);
  private readonly aiErrorKey = signal<string | null>(null);
  protected readonly buyChatQuestion = computed(() => {
    const product = this.product();
    const quote = this.quote();
    const quantity = this.selection().quantity;
    if (!product || !quote || quantity === null) return '';
    return this.locale.language() === 'ar'
      ? `هل أشتري ${quantity} من ${product.name} أم أستأجرها لمدة ${quote.days} أيام؟ قارني أفضل عروض الشراء والتأجير المتاحة، مع التوصيل والتأمين المسترد، وأخبريني أيهما أوفر وبكم.`
      : `Should I buy ${quantity} ${product.name}, or rent them for ${quote.days} days? Compare the best available purchase and rental offers, including delivery and the refundable deposit, and tell me which option is more cost-effective and by how much.`;
  });
  private readonly currentAiRequestKey = computed(() => JSON.stringify({
    productId: this.product()?.id,
    selection: this.selection(),
    offers: this.offerComparisons()?.map(offer => ({ id: offer.id, offerType: offer.offerType, totalCost: offer.totalCost })) ?? null,
    language: this.locale.language(),
  }));
  protected readonly aiResponse = computed(() => {
    const response = this.aiResponseState();
    return response?.key === this.currentAiRequestKey() ? response.answer : null;
  });
  protected readonly aiError = computed(() => {
    const errorKey = this.aiErrorKey();
    return errorKey !== null && errorKey === this.currentAiRequestKey();
  });
  protected readonly availabilityChatOpen = signal(false);
  protected readonly availabilityAiLoading = signal(false);
  private readonly availabilityAnswerState = signal<{ key: string; answer: string } | null>(null);
  private readonly availabilityErrorKey = signal<string | null>(null);
  protected readonly availabilityChatQuestion = computed(() => {
    const product = this.product();
    const selection = this.selection();
    const quantity = selection.quantity;
    if (!product || quantity === null) return '';
    return this.locale.language() === 'ar'
      ? `أحتاج ${quantity} من ${product.name} من ${selection.startDate} إلى ${selection.endDate}. افحصي التوفر واقترحي أفضل حل، بما فيه تقسيم الكمية بين الشركات إذا لزم.`
      : `I need ${quantity} ${product.name} from ${selection.startDate} to ${selection.endDate}. Check availability and suggest the best solution, including a split across companies if needed.`;
  });
  private readonly currentAvailabilityRequestKey = computed(() => JSON.stringify({
    productId: this.product()?.id,
    selection: this.selection(),
    available: this.quote()?.available,
    split: this.multiCompanyPlan()?.offers.map(offer => ({ id: offer.product.id, quantity: offer.quantity })),
    language: this.locale.language(),
  }));
  protected readonly availabilityAiAnswer = computed(() => {
    const response = this.availabilityAnswerState();
    return response?.key === this.currentAvailabilityRequestKey() ? response.answer : null;
  });
  protected readonly availabilityAiError = computed(() => {
    const errorKey = this.availabilityErrorKey();
    return errorKey !== null && errorKey === this.currentAvailabilityRequestKey();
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

  protected openBuyAdvisorChat(): void {
    if (!this.quote() || !this.canCompareBuyRent()) return;
    this.chatOpen.set(true);
    if (!this.aiLoading() && !this.aiResponse()) void this.askAiRentalAdvisor();
  }

  protected closeBuyAdvisorChat(): void {
    this.chatOpen.set(false);
  }

  protected openAvailabilityChat(): void {
    if (this.quote()?.canRent !== false) return;
    this.availabilityChatOpen.set(true);
    if (!this.availabilityAiLoading() && !this.availabilityAiAnswer()) void this.askAiAvailability();
  }

  protected closeAvailabilityChat(): void {
    this.availabilityChatOpen.set(false);
  }

  protected async askAiAvailability(): Promise<void> {
    const product = this.product();
    const quote = this.quote();
    const selection = this.selection();
    const quantity = selection.quantity;
    const question = this.availabilityChatQuestion();
    if (!product || !quote || quote.canRent || quantity === null || !question) return;

    const plan = this.multiCompanyPlan();
    const alternatives = this.alternatives();
    const marketplaceProducts = this.marketplaceProductsState();
    const companyByProductId = new Map(Array.isArray(marketplaceProducts)
      ? marketplaceProducts.filter(item => !!item.id).map(item => [item.id!, item.company || `Company ${item.companyId ?? ''}`])
      : []);
    const context: RentalAvailabilityAiContext = {
      equipment: { name: product.name, totalStock: product.stock },
      request: {
        startDate: selection.startDate,
        endDate: selection.endDate,
        days: quote.days,
        quantity,
      },
      availability: {
        canRent: quote.canRent,
        availableFromThisCompany: quote.available,
        peakReserved: quote.peakBooked,
      },
      alternatives: {
        reducedQuantity: alternatives?.reducedQuantity ?? null,
        nextPeriod: alternatives?.nextPeriod ?? null,
      },
      companySplit: plan ? {
        requestedQuantity: plan.requestedQuantity,
        availableQuantity: plan.availableQuantity,
        complete: plan.complete,
        offers: plan.offers.map(offer => ({
          equipmentName: offer.product.name,
          companyName: companyByProductId.get(offer.product.id) || `Company ${offer.product.companyId}`,
          quantity: offer.quantity,
          rentalCost: offer.rentalCost,
          deliveryFee: offer.deliveryFee,
          refundableDeposit: offer.deposit,
          amountDue: offer.total,
        })),
      } : null,
    };

    const key = this.currentAvailabilityRequestKey();
    this.availabilityAiLoading.set(true);
    this.availabilityErrorKey.set(null);
    this.availabilityAnswerState.set(null);
    try {
      const answer = await this.rentalAi.answerAvailability(question, context);
      if (key === this.currentAvailabilityRequestKey()) this.availabilityAnswerState.set({ key, answer });
    } catch {
      if (key === this.currentAvailabilityRequestKey()) this.availabilityErrorKey.set(key);
    } finally {
      this.availabilityAiLoading.set(false);
    }
  }

  protected async askAiRentalAdvisor(): Promise<void> {
    const product = this.product();
    const quote = this.quote();
    const selection = this.selection();
    const quantity = selection.quantity;
    const question = this.buyChatQuestion();
    if (!product || !quote || quantity === null || !question) return;

    const key = this.currentAiRequestKey();
    const plan = this.multiCompanyPlan();
    const alternatives = this.alternatives();
    const offers = this.offerComparisons();
    if (!offers) return;
    const recommendation = offers.find(offer => offer.recommended);
    const comparison = this.priceRecommendation();
    const context: RentalAiContext = {
      equipment: {
        name: product.name,
        stock: product.stock,
        dailyRate: product.dailyRate,
      },
      request: {
        startDate: selection.startDate,
        endDate: selection.endDate,
        quantity,
      },
      quote: {
        days: quote.days,
        canRent: quote.canRent,
        availableQuantity: quote.available,
        rentalCost: quote.rentalCost,
        deliveryFee: product.deliveryFee,
        refundableDeposit: quote.deposit,
        total: quote.total,
      },
      alternatives: {
        nextPeriod: alternatives?.nextPeriod ?? null,
        reducedQuantity: alternatives?.reducedQuantity ?? null,
        otherCompanyOffers: (plan?.offers ?? [])
          .filter(offer => offer.product.companyId !== product.companyId)
          .map(offer => ({
            equipmentName: offer.product.name,
            quantity: offer.quantity,
            total: offer.total,
          })),
        completeSplit: plan?.complete ?? null,
        uncoveredQuantity: plan ? plan.requestedQuantity - plan.availableQuantity : 0,
      },
      availableOffers: offers.map(offer => ({
        offerType: offer.offerType,
        equipmentName: offer.equipmentName,
        companyName: offer.companyName,
        totalCost: offer.totalCost,
        deliveryFee: offer.deliveryFee,
        refundableDeposit: offer.refundableDeposit,
        amountDue: offer.amountDue,
      })),
      recommendation: recommendation ? {
        offerType: recommendation.offerType,
        equipmentName: recommendation.equipmentName,
        companyName: recommendation.companyName,
        totalCost: recommendation.totalCost,
      } : null,
      purchaseRentalSummary: comparison && comparison.kind !== 'purchase-only' && comparison.kind !== 'rental-only'
        ? {
            recommendation: comparison.kind,
            purchaseTotal: comparison.purchase.totalCost,
            rentalTotal: comparison.rental.totalCost,
            savings: comparison.difference,
            refundableDeposit: comparison.rental.refundableDeposit,
            days: quote.days,
            quantity,
          }
        : null,
    };

    this.aiLoading.set(true);
    this.aiErrorKey.set(null);
    this.aiResponseState.set(null);
    try {
      const answer = await this.rentalAi.answer(question, context);
      if (key === this.currentAiRequestKey()) this.aiResponseState.set({ key, answer });
    } catch {
      if (key === this.currentAiRequestKey()) this.aiErrorKey.set(key);
    } finally {
      this.aiLoading.set(false);
    }
  }
}
