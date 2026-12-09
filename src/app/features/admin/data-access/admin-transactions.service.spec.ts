import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AdminTransactionsService, TransactionData } from './admin-transactions.service';
import { environment } from '../../../../environments/environment';

describe('AdminTransactionsService read-only monitoring', () => {
  let service: AdminTransactionsService;
  let http: HttpTestingController;
  const orders = `${environment.api.checkout}/orders`;
  const rentals = `${environment.api.rentals}/rentals`;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AdminTransactionsService); http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('reads both sources without issuing any transaction mutations', () => {
    let result: TransactionData | undefined;
    service.load().subscribe((data) => result = data);
    const orderRequest = http.expectOne(orders); const rentalRequest = http.expectOne(rentals);
    expect(orderRequest.request.method).toBe('GET'); expect(rentalRequest.request.method).toBe('GET');
    orderRequest.flush([{ id: '1', orderNumber: 'ORD-1', orderStatus: 'confirmed', payment: { status: 'paid' } }]);
    rentalRequest.flush([{ id: '1', rentalNumber: 'RNT-1', rentalStatus: 'returned', payment: { status: 'paid' } }]);
    expect(result?.orders.data[0].kind).toBe('order'); expect(result?.rentals.data[0].kind).toBe('rental');
    http.expectNone((request) => request.method !== 'GET');
  });

  it('retains orders when the rental API fails and distinguishes failure from empty data', () => {
    let result: TransactionData | undefined;
    service.load().subscribe((data) => result = data);
    http.expectOne(orders).flush([]);
    http.expectOne(rentals).flush({}, { status: 500, statusText: 'Unavailable' });
    expect(result?.orders).toEqual({ data: [], failed: false });
    expect(result?.rentals).toEqual({ data: [], failed: true });
  });

  it('rejects malformed lists without losing the other source', () => {
    let result: TransactionData | undefined;
    service.load().subscribe((data) => result = data);
    http.expectOne(orders).flush({ invalid: 'response' });
    http.expectOne(rentals).flush([{ id: 2, rentalStatus: 'active' }]);
    expect(result?.orders.failed).toBe(true); expect(result?.rentals.data[0].id).toBe('2');
  });

  it.each(['order', 'rental'] as const)('fetches the latest %s details using GET only', (kind) => {
    let id = '';
    service.get(kind, '1').subscribe((record) => id = record.id);
    const request = http.expectOne(`${kind === 'order' ? orders : rentals}/1`);
    expect(request.request.method).toBe('GET'); request.flush({ id: '1' });
    expect(id).toBe('1'); http.expectNone((next) => next.method !== 'GET');
  });

  it('rejects a detail response for the wrong transaction', () => {
    let failed = false;
    service.get('order', '1').subscribe({ error: () => failed = true });
    http.expectOne(`${orders}/1`).flush({ id: '2' }); expect(failed).toBe(true);
  });
});
