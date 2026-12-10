import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, from, forkJoin, map, of, switchMap, throwError } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { CompaniesApiService } from '@core/api/companies-api.service';
import { environment } from '../../../../environments/environment';

import {
  AvailabilityBlock,
  Rental,
  RentalDraft,
  RentalFilters,
  RentalPaymentPhase,
  RentalStatusChange,
  RENTAL_TERMS_VERSION,
} from './rental-api.models';
import { rentalPaymentSummary } from './rental-payment';
import {
  calculateLateReturn,
  calculateRentalQuote,
  getStockReservations,
  RentalProduct,
} from './rental-quote';

const allowedPreviousStatus = {
  approved: 'pending',
  rejected: 'pending',
  delivered: 'approved',
  returned: 'delivered',
} as const;

interface CatalogProduct {
  id: string;
  companyId: string;
  name: string;
  categoryId?: string | number;
  status: string;
  offerType: string;
  totalQuantity: number;
  soldQuantity: number;
  dailyRentalPrice: number | null;
  weeklyRentalPrice?: number;
  availabilityStart?: string;
  availabilityEnd?: string;
  salePrice: number | null;
  deliveryFee: number;
  securityDeposit: number;
  rentalTerms?: { minimumDays?: number };
}

function isAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function toRentalProduct(product: CatalogProduct): RentalProduct | null {
  if (typeof product.id !== 'string' || !product.id || typeof product.companyId !== 'string' || !product.companyId ||
      typeof product.name !== 'string' || !product.name.trim() ||
      product.status !== 'active' || product.offerType !== 'rent' ||
      !Number.isInteger(product.totalQuantity) || product.totalQuantity < 0 ||
      !Number.isInteger(product.soldQuantity) || product.soldQuantity < 0 ||
      !isAmount(product.dailyRentalPrice) || !isAmount(product.deliveryFee) || !isAmount(product.securityDeposit)) {
    return null;
  }
  const minimumDays = product.rentalTerms?.minimumDays ?? 1;
  return {
    id: product.id,
    companyId: product.companyId,
    name: product.name,
    ...(product.categoryId !== undefined ? { categoryId: String(product.categoryId) } : {}),
    stock: Math.max(0, product.totalQuantity - product.soldQuantity),
    dailyRate: product.dailyRentalPrice,
    salePrice: null,
    weeklyRate: product.weeklyRentalPrice, availabilityStart: product.availabilityStart, availabilityEnd: product.availabilityEnd,
    deliveryFee: product.deliveryFee,
    depositPerItem: product.securityDeposit,
    minimumDays: Number.isInteger(minimumDays) && minimumDays > 0 ? minimumDays : 1,
  };
}

@Injectable({ providedIn: 'root' })
export class RentalService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly companies = inject(CompaniesApiService);
  private readonly apiUrl = environment.api.rentals;
  private readonly rentalsUrl = `${this.apiUrl}/rentals`;
  private readonly productsUrl = `${environment.api.marketplace}/products`;

  loadProduct(productId: string | null) {
    if (!productId) return of(null);
    return this.http.get<CatalogProduct>(`${this.productsUrl}/${encodeURIComponent(productId)}`).pipe(
      switchMap(product => this.companies.getById(product.companyId).pipe(map(company => company?.status === 'approved' ? toRentalProduct(product) : null))),
      catchError((error: HttpErrorResponse) => error.status === 404 ? of(null) : throwError(() => error)),
    );
  }

  loadCompanyProducts(companyId: string) {
    return this.findEquipmentCompanyId(this.auth.requireAccount(['equipmentOwner']).id).pipe(switchMap(owned => {
      if (owned !== companyId) return throwError(() => new Error('This company does not belong to your account.'));
      return this.http.get<CatalogProduct[]>(this.productsUrl, { params: { companyId } }).pipe(
      map(products => products
        .filter(product => product.companyId === companyId)
        .map(toRentalProduct)
        .filter(product => product !== null)),
    );
    }));
  }

  loadRentableProducts() {
    return forkJoin({products: this.http.get<CatalogProduct[]>(this.productsUrl), companies: this.companies.getApproved()}).pipe(
      map(({products, companies}) => products.filter(p => companies.some(c => c.id === p.companyId)).map(toRentalProduct).filter((p): p is RentalProduct => p !== null)));
  }

  listRentals(filters: RentalFilters = {}) {
    return from(this.auth.ready).pipe(switchMap(() => {
      if (filters.companyId) {
        const user = this.auth.requireAccount(['equipmentOwner']);
        return this.findEquipmentCompanyId(user.id).pipe(switchMap(companyId => companyId === filters.companyId
          ? this.readRentals({...filters, companyId}) : throwError(() => new Error('These rentals do not belong to your company.'))));
      }
      const user = this.auth.requireAccount(['customer']);
      if (filters.userId && filters.userId !== user.id) return throwError(() => new Error('These rentals do not belong to your account.'));
      return this.readRentals({...filters, userId: user.id});
    }));
  }

  private readRentals(filters: RentalFilters = {}) {
    const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined));
    return this.http.get<Rental[]>(this.rentalsUrl, {params}).pipe(
      map(items => items.filter(r => (!filters.userId || r.userId === filters.userId) && (!filters.companyId || r.companyId === filters.companyId) && (!filters.eventId || r.eventId === filters.eventId))),
      catchError((error: HttpErrorResponse) => error.status === 404 ? of([]) : throwError(() => error)),
    );
  }

  private readRental(id: string) { return this.http.get<Rental>(`${this.rentalsUrl}/${encodeURIComponent(id)}`); }

  getRental(id: string) {
    return from(this.auth.ready).pipe(switchMap(() => {
      const user = this.auth.requireAccount(['customer','equipmentOwner']);
      return this.readRental(id).pipe(switchMap(rental => {
        if (user.role === 'customer') return rental.userId === user.id ? of(rental) : throwError(() => new Error('This rental does not belong to your account.'));
        return this.findEquipmentCompanyId(user.id).pipe(map(companyId => {
          if (rental.companyId !== companyId) throw new Error('This rental does not belong to your company.');
          return rental;
        }));
      }));
    }));
  }

  findEquipmentCompanyId(ownerId: string) {
    return from(this.auth.ready).pipe(switchMap(() => {
      const user = this.auth.requireAccount(['equipmentOwner']);
      if (user.id !== ownerId) return throwError(() => new Error('This company does not belong to your account.'));
      return this.companies.getByOwner(user.id).pipe(map(company => company?.status === 'approved' ? company.id : undefined));
    }));
  }

  createRental(draft: RentalDraft) {
    if (this.auth.requireAccount(['customer']).id !== draft.userId) return throwError(() => new Error('Sign in with your own verified account.'));
    const today = new Date().toLocaleDateString('en-CA');
    if (draft.startDate < today) return throwError(() => new Error('Choose a current or future rental start date.'));
    if (!draft.productId || !draft.userId.trim() || !draft.deliveryAddress.city.trim()) {
      return throwError(() => new Error('Select equipment and a customer account, and enter the delivery city.'));
    }
    if (draft.acceptedTermsVersion !== RENTAL_TERMS_VERSION) {
      return throwError(() => new Error('Accept the displayed version of the rental terms before submitting the request.'));
    }

    const rentalNumber = draft.checkoutKey ? `RNT-CART-${draft.userId}-${draft.checkoutKey}` : `RNT-${crypto.randomUUID()}`;
    const previous = draft.checkoutKey ? this.readRentals({ userId: draft.userId }).pipe(map(items => items.find(item => item.rentalNumber === rentalNumber))) : of(undefined);
    return previous.pipe(switchMap(existing => {
      if (existing) {
        if (existing.startDate !== draft.startDate || existing.endDate !== draft.endDate || existing.eventId !== (draft.eventId || null)
          || existing.items.length !== 1 || existing.items[0].productId !== draft.productId || existing.items[0].quantity !== draft.quantity)
          return throwError(() => new Error('This cart item already has a rental request. Review My rentals before submitting again.'));
        return of(existing);
      }
      return forkJoin({ product: this.loadProduct(draft.productId), bookings: this.loadReservations(),
      event: draft.eventId ? this.http.get<{userId:string}>(`${environment.api.eventPlanning}/events/${encodeURIComponent(draft.eventId)}`) : of(null),
    }).pipe(
      switchMap(({ product, bookings, event }) => {
        if (event && event.userId !== draft.userId) return throwError(() => new Error('Select an event belonging to your account.'));
        if (!product) return throwError(() => new Error('This item is not listed for rental.'));
        const quote = calculateRentalQuote(product, bookings, draft, draft.quantity);
        if (!quote?.canRent) {
          return throwError(() => new Error('The requested dates or quantity are not available for rental.'));
        }
        if (draft.expectedTotal !== undefined && quote.total !== draft.expectedTotal) {
          return throwError(() => new Error('The price changed. Reload the review and confirm the updated total.'));
        }

        const now = new Date().toISOString();
        const rental: Omit<Rental, 'id'> = {
          rentalNumber,
          userId: draft.userId.trim(),
          companyId: product.companyId,
          eventId: draft.eventId || null,
          items: [{
            productId: product.id,
            productName: product.name,
            quantity: draft.quantity,
            unitDailyPrice: product.dailyRate,
            total: quote.rentalCost,
          }],
          startDate: draft.startDate,
          endDate: draft.endDate,
          actualReturnDate: null,
          rentalDays: quote.days,
          rentalCost: quote.rentalCost,
          deliveryFee: product.deliveryFee,
          securityDeposit: quote.deposit,
          totalPrice: quote.total,
          rentalStatus: 'pending',
          payment: { status: 'pending', isMock: true, paidAmount: 0 },
          depositStatus: 'pending',
          contract: { accepted: true, termsVersion: RENTAL_TERMS_VERSION },
          deliveryAddress: { ...draft.deliveryAddress, city: draft.deliveryAddress.city.trim() },
          conditionBefore: {},
          conditionAfter: {},
          statusHistory: [{ status: 'pending', changedAt: now }],
          createdAt: now,
        };
        return this.http.post<Rental>(this.rentalsUrl, rental);
      }),
      );
    }));
  }

  recordMockPayment(id: string, userId: string, phase: RentalPaymentPhase) {
    if (this.auth.requireAccount(['customer']).id !== userId) return throwError(() => new Error('This rental does not belong to your account.'));
    return this.getRental(id).pipe(
      switchMap(rental => {
        if (rental.userId !== userId) {
          return throwError(() => new Error('This request does not belong to this account.'));
        }
        const summary = rentalPaymentSummary(rental);
        if ((phase === 'initial' && summary.initialPaid) ||
            (phase === 'late' && rental.rentalStatus === 'returned' && summary.initialPaid && !summary.outstanding)) {
          return of(rental);
        }
        if (summary.action !== phase) {
          return throwError(() => new Error('Payment is not available for this request right now.'));
        }
        const paidAt = new Date().toISOString();
        const payment: Rental['payment'] = {
          ...rental.payment,
          status: 'paid',
          isMock: true,
          paidAmount: Math.round((summary.paid + summary.outstanding) * 1000) / 1000,
          ...(phase === 'initial' ? { paidAt } : { latePaidAt: paidAt }),
        };
        return this.http.put<Rental>(`${this.rentalsUrl}/${encodeURIComponent(id)}`, {
          payment,
          ...(phase === 'initial' && rental.securityDeposit > 0 ? { depositStatus: 'held' } : {}),
        });
      }),
    );
  }

  updateRentalStatus(id: string, companyId: string, change: RentalStatusChange) {
    const userId = this.auth.requireAccount(['equipmentOwner']).id;
    return this.findEquipmentCompanyId(userId).pipe(switchMap(owned => {
      if (owned !== companyId) return throwError(() => new Error('This company does not belong to your account.'));
      return this.changeRentalStatus(id, companyId, change);
    }));
  }
  private changeRentalStatus(id: string, companyId: string, change: RentalStatusChange) {
    return this.readRental(id).pipe(
      switchMap((rental) => {
        if (rental.companyId !== companyId) {
          return throwError(() => new Error('This request belongs to another company.'));
        }
        if (rental.rentalStatus === change.status) return of(rental);
        if (rental.rentalStatus !== allowedPreviousStatus[change.status]) {
          return throwError(() => new Error('This status change is not allowed from the request’s current status.'));
        }
        if (change.status === 'delivered' && !rentalPaymentSummary(rental).initialPaid) {
          return throwError(() => new Error('The customer must complete demo payment before delivery can be recorded.'));
        }

        const changedAt = new Date().toISOString();
        const url = `${this.rentalsUrl}/${encodeURIComponent(id)}`;
        if (change.status === 'returned') {
          const late = calculateLateReturn(rental, change.actualReturnDate);
          if (!late) {
            return throwError(() => new Error('Enter a valid actual return date on or after the rental start date.'));
          }
          const heldDeposit = rental.depositStatus === 'held' && rental.payment.status === 'paid'
            ? rental.securityDeposit
            : 0;
          const depositApplied = Math.min(heldDeposit, late.lateFee);
          const depositRefunded = Math.round((heldDeposit - depositApplied) * 1000) / 1000;
          return this.http.put<Rental>(url, {
            rentalStatus: change.status,
            actualReturnDate: change.actualReturnDate,
            ...(heldDeposit > 0 ? {
              depositStatus: depositRefunded > 0 ? 'refunded' : 'forfeited',
              payment: { ...rental.payment, depositApplied, depositRefunded },
            } : {}),
            rentalDays: rental.rentalDays + late.lateDays,
            rentalCost: Math.round((rental.rentalCost + late.lateFee) * 1000) / 1000,
            totalPrice: Math.round((rental.totalPrice + late.lateFee) * 1000) / 1000,
            statusHistory: [
              ...rental.statusHistory,
              { status: change.status, changedAt, ...late },
            ],
          });
        }
        const update = {
          rentalStatus: change.status,
          statusHistory: [...rental.statusHistory, { status: change.status, changedAt }],
        };
        if (change.status !== 'approved') return this.http.put<Rental>(url, update);

        const quantities = new Map<string, number>();
        for (const item of rental.items) {
          quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
        }
        if (!quantities.size) return throwError(() => new Error('This request has no rental items.'));
        return forkJoin({
          bookings: this.loadReservations(),
          products: forkJoin([...quantities.keys()].map(productId => this.loadProduct(productId))),
        }).pipe(
          switchMap(({ bookings, products }) => {
            const available = products.every(product => product?.companyId === rental.companyId &&
              calculateRentalQuote(product, bookings, rental, quantities.get(product.id) ?? null)?.canRent);
            if (!available) {
              return throwError(() => new Error('The requested quantity is no longer available. The request was not approved.'));
            }
            return this.http.put<Rental>(url, update);
          }),
        );
      }),
    );
  }

  cancelRental(id: string) {
    return this.getRental(id).pipe(switchMap(rental => {
      if (rental.userId !== this.auth.profile()?.id || !['pending','approved'].includes(rental.rentalStatus) ||
        rental.startDate <= new Date().toLocaleDateString('en-CA')) return throwError(() => new Error('Only your own requests that have not started can be cancelled.'));
      return this.http.put<Rental>(`${this.rentalsUrl}/${encodeURIComponent(id)}`, {
        rentalStatus: 'cancelled', payment: {...rental.payment, status: rental.payment.status === 'paid' ? 'refunded' : rental.payment.status},
        depositStatus: rental.depositStatus === 'held' ? 'refunded' : rental.depositStatus,
        statusHistory: [...rental.statusHistory, {status: 'cancelled', changedAt: new Date().toISOString()}],
      });
    }));
  }

  loadReservations() {
    return forkJoin({
      rentals: this.readRentals(),
      blocks: this.http.get<AvailabilityBlock[]>(`${this.apiUrl}/availability`),
    }).pipe(map(({ rentals, blocks }) => getStockReservations(rentals, blocks)));
  }
}
