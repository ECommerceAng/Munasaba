import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@core/auth/auth.service';
import { CompaniesApiService } from '@core/api/companies-api.service';
import { Company } from '@core/models/user.model';
import { firstValueFrom, of } from 'rxjs';

import { Rental, RENTAL_TERMS_VERSION } from './rental-api.models';
import { rentalPaymentSummary } from './rental-payment';
import { RentalService } from './rental.service';

describe('RentalService', () => {
  const baseUrl = 'https://6b150acaaa93651fbc361b3b.mockapi.io/api/v1';
  const productsUrl = 'https://6b190b9f024dcaf4a4c1c7c1.mockapi.io/api/v1/products';
  const companiesUrl = 'https://6b190801024dcaf4a4c1c0fd.mockapi.io/companies';
  const product = {
    id: '1', companyId: '1', name: 'Event Chair', status: 'active', offerType: 'rent',
    totalQuantity: 200, soldQuantity: 10, dailyRentalPrice: 2, salePrice: 25,
    deliveryFee: 10, securityDeposit: 1, rentalTerms: { minimumDays: 1 },
  };
  const draft = {
    productId: '1',
    userId: '1',
    startDate: '2026-12-18',
    endDate: '2026-12-21',
    quantity: 50,
    deliveryAddress: { city: 'Amman' },
    acceptedTermsVersion: RENTAL_TERMS_VERSION,
    customerName: 'Test Customer',
    customerSignatureImage: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/k0cAAAAASUVORK5CYII=',
  };
  let profileId = '1';
  let service: RentalService;
  let http: HttpTestingController;

  beforeEach(() => {
    profileId = '1';
    vi.useFakeTimers({toFake: ['Date']});
    vi.setSystemTime(new Date('2026-12-09T12:00:00Z'));
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(),
      {provide: AuthService, useValue: {ready: Promise.resolve(), profile: () => ({id: profileId}), requireAccount: (roles: string[]) => ({id: profileId, role: roles[0]}), emailVerified: () => true}},
    ] });
    service = TestBed.inject(RentalService);
    http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(CompaniesApiService), 'getById').mockReturnValue(of({id: '1', status: 'approved'} as Company));
    vi.spyOn(service, 'findEquipmentCompanyId').mockReturnValue(of('1'));
  });

  afterEach(() => { http.verify(); vi.useRealTimers(); });

  it('recovers a saved cart rental on retry without posting a duplicate request', async () => {
    const saved = { id: '88', rentalNumber: 'RNT-CART-1-cart-line', userId: '1', companyId: '1',
      startDate: draft.startDate, endDate: draft.endDate, eventId: null,
      items: [{ productId: '1', quantity: draft.quantity }] };
    const result = firstValueFrom(service.createRental({ ...draft, checkoutKey: 'cart-line' }));
    http.expectOne(`${baseUrl}/rentals?userId=1`).flush([saved]);
    await expect(result).resolves.toMatchObject({ id: '88' });
    http.expectNone((request) => request.method === 'POST');
    http.expectNone(`${productsUrl}/1`);
  });

  it('does not reuse a saved cart request for a different quantity', async () => {
    const result = firstValueFrom(service.createRental({ ...draft, checkoutKey: 'cart-line' }));
    const denied = expect(result).rejects.toThrow('already has a rental request');
    http.expectOne(`${baseUrl}/rentals?userId=1`).flush([{ rentalNumber: 'RNT-CART-1-cart-line', userId: '1',
      startDate: draft.startDate, endDate: draft.endDate, eventId: null,
      items: [{ productId: '1', quantity: 1 }] }]);
    await denied;
    http.expectNone((request) => request.method === 'POST');
  });

  it('resolves an approved equipment company from the signed-in profile ID', async () => {
    profileId = '2';
    vi.mocked(service.findEquipmentCompanyId).mockRestore();
    const result = firstValueFrom(service.findEquipmentCompanyId('2'));
    await Promise.resolve();
    http.expectOne(`${companiesUrl}?ownerId=2`).flush([
      { id: '3', ownerId: '2', status: 'pending' },
      { id: '1', ownerId: '2', status: 'approved' },
    ]);
    await expect(result).resolves.toBe('1');
  });

  it('checks availability and posts a pending rental with the agreed amounts and fields', async () => {
    const result = firstValueFrom(service.createRental(draft));
    http.expectOne(`${productsUrl}/1`).flush(product);
    http.expectOne(`${baseUrl}/rentals`).flush([]);
    http.expectOne(`${baseUrl}/availability`).flush([]);
    const create = http.expectOne({ method: 'POST', url: `${baseUrl}/rentals` });
    const payload: Omit<Rental, 'id'> = create.request.body;
    expect(create.request.body).not.toHaveProperty('id');
    expect(payload.items[0]).toMatchObject({ productId: '1', quantity: 50, unitDailyPrice: 2, total: 300 });
    expect(payload).toMatchObject({
      companyId: '1',
      rentalStatus: 'pending',
      rentalDays: 3,
      securityDeposit: 75,
      totalPrice: 385,
      eventId: null,
      actualReturnDate: null,
      contract: {
        accepted: true,
        termsVersion: RENTAL_TERMS_VERSION,
        snapshot: { rentalCost: 300, deliveryFee: 10, securityDeposit: 75, totalPrice: 385 },
      },
    });
    create.flush({ id: '8', ...payload });
    await expect(result).resolves.toMatchObject({ id: '8', rentalStatus: 'pending' });
  });

  it.each([null, 'v1'])('blocks requests without approval of the current terms (%s)', async acceptedTermsVersion => {
    await expect(firstValueFrom(service.createRental({ ...draft, acceptedTermsVersion })))
      .rejects.toThrow('rental terms');
    http.expectNone({ method: 'POST', url: `${baseUrl}/rentals` });
  });

  it('excludes sold inventory and ignores catalog samples unavailable for rent', async () => {
    const products = firstValueFrom(service.loadCompanyProducts('1'));
    http.expectOne(`${productsUrl}?companyId=1`).flush([
      product,
      { ...product, id: '2', offerType: 'sale' },
      { ...product, id: '3', companyId: '2' },
    ]);
    await expect(products).resolves.toMatchObject([{ id: '1', stock: 190, salePrice: null, dailyRate: 2 }]);
  });

  it('requires a new checkout review if the live catalog price changes', async () => {
    const attempted = firstValueFrom(service.createRental({ ...draft, expectedTotal: 385 }));
    const result = expect(attempted).rejects.toThrow('price changed');
    http.expectOne(`${productsUrl}/1`).flush({ ...product, dailyRentalPrice: 3 });
    http.expectOne(`${baseUrl}/rentals`).flush([]);
    http.expectOne(`${baseUrl}/availability`).flush([]);
    http.expectNone({ method: 'POST', url: `${baseUrl}/rentals` });
    await result;
  });

  it('rechecks stock when approving and skips the update if another rental claimed it', async () => {
    const attempted = firstValueFrom(service.updateRentalStatus('8', '1', {
      status: 'approved',
      companySignatureImage: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/k0cAAAAASUVORK5CYII=',
    }));
    const result = expect(attempted).rejects.toThrow('no longer available');
    const pending = {
      id: '8',
      companyId: '1',
      rentalStatus: 'pending',
      contract: { accepted: true, customerSignature: {}, snapshot: {} },
      startDate: draft.startDate,
      endDate: draft.endDate,
      items: [{ productId: '1', quantity: 50 }],
      statusHistory: [],
    };
    http.expectOne(`${baseUrl}/rentals/8`).flush(pending);
    http.expectOne(`${baseUrl}/rentals`).flush([
      pending,
      { ...pending, id: '9', rentalStatus: 'approved', items: [{ productId: '1', quantity: 150 }] },
    ]);
    http.expectOne(`${baseUrl}/availability`).flush([]);
    http.expectOne(`${productsUrl}/1`).flush(product);
    http.expectNone({ method: 'PUT', url: `${baseUrl}/rentals/8` });
    await result;
  });

  it.each([
    { actualReturnDate: '2026-12-20', lateDays: 0, lateFee: 0 },
    { actualReturnDate: '2026-12-21', lateDays: 0, lateFee: 0 },
    { actualReturnDate: '2026-12-23', lateDays: 2, lateFee: 40 },
  ])('records the amount due for a return on $actualReturnDate', async ({ actualReturnDate, lateDays, lateFee }) => {
    const delivered = {
      id: '8',
      companyId: '1',
      rentalStatus: 'delivered',
      startDate: draft.startDate,
      endDate: draft.endDate,
      rentalDays: 3,
      rentalCost: 60,
      deliveryFee: 10,
      securityDeposit: 15,
      totalPrice: 85,
      items: [
        { productId: '1', quantity: 5, unitDailyPrice: 2 },
        { productId: '2', quantity: 2, unitDailyPrice: 5 },
      ],
      statusHistory: [],
    };
    const change = { status: 'returned', actualReturnDate, condition: 'good' } as const;
    const result = firstValueFrom(service.updateRentalStatus('8', '1', change));
    http.expectOne({ method: 'GET', url: `${baseUrl}/rentals/8` }).flush(delivered);
    const returned = http.expectOne({ method: 'PUT', url: `${baseUrl}/rentals/8` });
    expect(returned.request.body).toMatchObject({
      rentalStatus: 'returned',
      actualReturnDate,
      rentalDays: 3 + lateDays,
      rentalCost: 60 + lateFee,
      totalPrice: 85 + lateFee,
      conditionAfter: { condition: 'good', notes: '' },
      statusHistory: [{ status: 'returned', lateDays, lateFee }],
    });
    expect(returned.request.body).not.toHaveProperty('endDate');
    const saved = { ...delivered, ...returned.request.body };
    returned.flush(saved);
    await expect(result).resolves.toMatchObject({ id: '8', totalPrice: 85 + lateFee });

    const retry = firstValueFrom(service.updateRentalStatus('8', '1', change));
    http.expectOne({ method: 'GET', url: `${baseUrl}/rentals/8` }).flush(saved);
    http.expectNone({ method: 'PUT', url: `${baseUrl}/rentals/8` });
    await expect(retry).resolves.toMatchObject({ totalPrice: 85 + lateFee });
  });

  it('records initial mock payment and holds the deposit only after company approval', async () => {
    const rental = {
      id: '8', userId: '1', companyId: '1', rentalStatus: 'approved',
      totalPrice: 85, securityDeposit: 15, payment: { status: 'pending', isMock: true },
    };
    const paid = firstValueFrom(service.recordMockPayment('8', '1', 'initial'));
    await Promise.resolve();
    http.expectOne({ method: 'GET', url: `${baseUrl}/rentals/8` }).flush(rental);
    const update = http.expectOne({ method: 'PUT', url: `${baseUrl}/rentals/8` });
    expect(update.request.body).toMatchObject({
      payment: { status: 'paid', isMock: true, paidAmount: 85 },
      depositStatus: 'held',
    });
    update.flush({ ...rental, ...update.request.body });
    await expect(paid).resolves.toMatchObject({ payment: { paidAmount: 85 } });
  });

  it('blocks delivery while waiting on initial payment', async () => {
    const attempted = firstValueFrom(service.updateRentalStatus('8', '1', { status: 'delivered', condition: 'good' }));
    const result = expect(attempted).rejects.toThrow('demo payment');
    http.expectOne({ method: 'GET', url: `${baseUrl}/rentals/8` }).flush({
      companyId: '1', rentalStatus: 'approved', payment: { status: 'pending', isMock: true },
    });
    http.expectNone({ method: 'PUT', url: `${baseUrl}/rentals/8` });
    await result;
  });

  it('settles only the overdue balance on a legacy paid rental and ignores a retry', async () => {
    const rental = {
      id: '8', userId: '1', rentalStatus: 'returned', totalPrice: 125,
      depositStatus: 'held', payment: { status: 'paid', isMock: true },
      statusHistory: [{ status: 'returned', lateDays: 2, lateFee: 40 }],
    };
    const paid = firstValueFrom(service.recordMockPayment('8', '1', 'late'));
    await Promise.resolve();
    http.expectOne({ method: 'GET', url: `${baseUrl}/rentals/8` }).flush(rental);
    const update = http.expectOne({ method: 'PUT', url: `${baseUrl}/rentals/8` });
    expect(update.request.body).toEqual({
      payment: { status: 'paid', isMock: true, paidAmount: 125, latePaidAt: expect.any(String) },
    });
    const saved = { ...rental, ...update.request.body };
    update.flush(saved);
    await expect(paid).resolves.toMatchObject({ payment: { paidAmount: 125 } });
    const retry = firstValueFrom(service.recordMockPayment('8', '1', 'late'));
    await Promise.resolve();
    http.expectOne({ method: 'GET', url: `${baseUrl}/rentals/8` }).flush(saved);
    http.expectNone({ method: 'PUT', url: `${baseUrl}/rentals/8` });
    await expect(retry).resolves.toMatchObject({ payment: { paidAmount: 125 } });
  });

  it.each([
    { actualReturnDate: '2026-12-20', depositApplied: 0, depositRefunded: 15, outstanding: 0 },
    { actualReturnDate: '2026-12-21', depositApplied: 0, depositRefunded: 15, outstanding: 0 },
    { actualReturnDate: '2026-12-22', depositApplied: 10, depositRefunded: 5, outstanding: 0 },
    { actualReturnDate: '2026-12-23', depositApplied: 15, depositRefunded: 0, outstanding: 5 },
  ])('settles the held deposit on return on $actualReturnDate', async ({
    actualReturnDate, depositApplied, depositRefunded, outstanding,
  }) => {
    const rental = {
      id: '8', userId: '1', companyId: '1', rentalStatus: 'delivered',
      startDate: draft.startDate, endDate: draft.endDate,
      rentalDays: 3, rentalCost: 30, securityDeposit: 15, totalPrice: 55,
      items: [{ productId: '1', quantity: 5, unitDailyPrice: 2 }], statusHistory: [],
      payment: { status: 'paid', isMock: true, paidAmount: 55 }, depositStatus: 'held',
    };
    const returned = firstValueFrom(service.updateRentalStatus('8', '1', { status: 'returned', actualReturnDate, condition: 'good' }));
    http.expectOne({ method: 'GET', url: `${baseUrl}/rentals/8` }).flush(rental);
    const settlement = http.expectOne({ method: 'PUT', url: `${baseUrl}/rentals/8` });
    expect(settlement.request.body).toMatchObject({
      depositStatus: depositRefunded > 0 ? 'refunded' : 'forfeited',
      payment: { paidAmount: 55, depositApplied, depositRefunded },
      conditionAfter: { condition: 'good', notes: '' },
    });
    if (actualReturnDate < rental.endDate) {
      expect(settlement.request.body).toMatchObject({ rentalDays: 3, rentalCost: 30, totalPrice: 55 });
    }
    const saved: Rental = { ...rental, ...settlement.request.body };
    settlement.flush(saved);
    expect(rentalPaymentSummary(await returned).outstanding).toBe(outstanding);

    if (outstanding) {
      const paid = firstValueFrom(service.recordMockPayment('8', '1', 'late'));
    await Promise.resolve();
      http.expectOne({ method: 'GET', url: `${baseUrl}/rentals/8` }).flush(saved);
      const balance = http.expectOne({ method: 'PUT', url: `${baseUrl}/rentals/8` });
      expect(balance.request.body.payment).toMatchObject({ paidAmount: 55 + outstanding, depositApplied });
      balance.flush({ ...saved, ...balance.request.body });
      expect(rentalPaymentSummary(await paid).outstanding).toBe(0);
    }
  });
});
