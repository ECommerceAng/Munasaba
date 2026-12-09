import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, forkJoin, map, of, switchMap, throwError } from 'rxjs';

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
      product.status !== 'active' || (product.offerType !== 'rent' && product.offerType !== 'both') ||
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
    salePrice: product.offerType === 'both' && isAmount(product.salePrice) ? product.salePrice : null,
    deliveryFee: product.deliveryFee,
    depositPerItem: product.securityDeposit,
    minimumDays: Number.isInteger(minimumDays) && minimumDays > 0 ? minimumDays : 1,
  };
}

@Injectable({ providedIn: 'root' })
export class RentalService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = 'https://6b150acaaa93651fbc361b3b.mockapi.io/api/v1';
  private readonly rentalsUrl = `${this.apiUrl}/rentals`;
  private readonly usersUrl = 'https://6b190801024dcaf4a4c1c0fd.mockapi.io/users';
  private readonly companiesUrl = 'https://6b190801024dcaf4a4c1c0fd.mockapi.io/companies';
  private readonly productsUrl = 'https://6b190b9f024dcaf4a4c1c7c1.mockapi.io/api/v1/products';

  loadProduct(productId: string | null) {
    if (!productId) return of(null);
    return this.http.get<CatalogProduct>(`${this.productsUrl}/${encodeURIComponent(productId)}`).pipe(
      map(toRentalProduct),
      catchError((error: HttpErrorResponse) => error.status === 404 ? of(null) : throwError(() => error)),
    );
  }

  loadCompanyProducts(companyId: string) {
    return this.http.get<CatalogProduct[]>(this.productsUrl, { params: { companyId } }).pipe(
      map(products => products
        .filter(product => product.companyId === companyId)
        .map(toRentalProduct)
        .filter(product => product !== null)),
    );
  }

  loadRentableProducts() {
    return this.http.get<CatalogProduct[]>(this.productsUrl).pipe(
      map(products => products.map(toRentalProduct).filter((product): product is RentalProduct => product !== null)),
    );
  }

  listRentals(filters?: RentalFilters) {
    const params = Object.fromEntries(Object.entries(filters ?? {}).filter(([, value]) => value !== undefined));
    return this.http.get<Rental[]>(this.rentalsUrl, { params }).pipe(
      map((rentals) =>
        rentals.filter((rental) =>
          (!filters?.userId || rental.userId === filters.userId) &&
          (!filters?.companyId || rental.companyId === filters.companyId) &&
          (!filters?.eventId || rental.eventId === filters.eventId),
        ),
      ),
    );
  }

  getRental(id: string) {
    return this.http.get<Rental>(`${this.rentalsUrl}/${encodeURIComponent(id)}`);
  }

  private findUserId(firebaseUid: string, role: string) {
    return this.http
      .get<{ id: string; firebaseUid: string; role: string }[]>(this.usersUrl, { params: { firebaseUid } })
      .pipe(map((users) => users.find((user) => user.firebaseUid === firebaseUid && user.role === role)?.id));
  }

  findCustomerId(firebaseUid: string) {
    return this.findUserId(firebaseUid, 'customer');
  }

  findEquipmentCompanyId(firebaseUid: string) {
    return this.findUserId(firebaseUid, 'equipmentOwner').pipe(
      switchMap((ownerId) => ownerId
        ? this.http.get<{ id: string; ownerId: string; status: string }[]>(this.companiesUrl, { params: { ownerId } })
          .pipe(map((companies) => companies.find((company) => company.ownerId === ownerId && company.status === 'approved')?.id))
        : of(undefined)),
    );
  }

  createRental(draft: RentalDraft) {
    if (!draft.productId || !draft.userId.trim() || !draft.deliveryAddress.city.trim()) {
      return throwError(() => new Error('Select equipment and a customer account, and enter the delivery city.'));
    }
    if (draft.acceptedTermsVersion !== RENTAL_TERMS_VERSION) {
      return throwError(() => new Error('Accept the displayed version of the rental terms before submitting the request.'));
    }

    return forkJoin({ product: this.loadProduct(draft.productId), bookings: this.loadReservations() }).pipe(
      switchMap(({ product, bookings }) => {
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
          rentalNumber: `RNT-${crypto.randomUUID()}`,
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
  }

  recordMockPayment(id: string, userId: string, phase: RentalPaymentPhase) {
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
    return this.getRental(id).pipe(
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

  loadReservations() {
    return forkJoin({
      rentals: this.listRentals(),
      blocks: this.http.get<AvailabilityBlock[]>(`${this.apiUrl}/availability`),
    }).pipe(map(({ rentals, blocks }) => getStockReservations(rentals, blocks)));
  }
}
