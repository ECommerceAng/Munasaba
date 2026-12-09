import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AdminProductsService } from './admin-products.service';
import { environment } from '../../../../environments/environment';

describe('AdminProductsService deletion protection', () => {
  let service: AdminProductsService;
  let http: HttpTestingController;
  const productUrl = `${environment.api.marketplace}/products/1`;
  const ordersUrl = `${environment.api.checkout}/orders`;
  const rentalsUrl = `${environment.api.rentals}/rentals`;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AdminProductsService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  function history(orders: unknown, rentals: unknown, soldQuantity: unknown = 0) {
    http.expectOne(productUrl).flush({ id: '1', soldQuantity });
    http.expectOne(ordersUrl).flush(orders as object);
    http.expectOne(rentalsUrl).flush(rentals as object);
  }

  it('blocks deletion of an ordered product, even for cancelled orders and numeric IDs', () => {
    let message = '';
    service.removeIfUnused('1').subscribe({ error: (error) => message = error.message });
    history([{ orderStatus: 'cancelled', items: [{ productId: 1 }] }], []);
    expect(message).toContain('cannot be deleted');
    http.expectNone((request) => request.method === 'DELETE');
  });

  it('blocks products referenced in historical rentals', () => {
    let blocked = false;
    service.removeIfUnused('1').subscribe({ error: () => blocked = true });
    history([], [{ rentalStatus: 'returned', items: [{ productId: '1' }] }]);
    expect(blocked).toBe(true);
    http.expectNone((request) => request.method === 'DELETE');
  });

  it('blocks recorded sales even if transactions return no references', () => {
    let blocked = false;
    service.removeIfUnused('1').subscribe({ error: () => blocked = true });
    history([], [], 4);
    expect(blocked).toBe(true);
    http.expectNone((request) => request.method === 'DELETE');
  });

  it('does not delete when the orders API fails', () => {
    let blocked = false;
    service.removeIfUnused('1').subscribe({ error: () => blocked = true });
    const product = http.expectOne(productUrl);
    const rentals = http.expectOne(rentalsUrl);
    http.expectOne(ordersUrl).flush({}, { status: 500, statusText: 'Unavailable' });
    expect(product.cancelled).toBe(true);
    expect(rentals.cancelled).toBe(true);
    expect(blocked).toBe(true);
    http.expectNone((request) => request.method === 'DELETE');
  });

  it.each([
    [{ invalid: true }, [], 0],
    [[{ items: 'invalid' }], [], 0],
    [[], [{ items: [{ name: 'missing productId' }] }], 0],
    [[], [], null],
  ])('blocks deletion when history cannot be validated (%#)', (orders, rentals, sold) => {
    let blocked = false;
    service.removeIfUnused('1').subscribe({ error: () => blocked = true });
    history(orders, rentals, sold);
    expect(blocked).toBe(true);
    http.expectNone((request) => request.method === 'DELETE');
  });

  it('deletes only after successful fresh checks and compares IDs exactly', () => {
    let completed = false;
    service.removeIfUnused('1').subscribe(() => completed = true);
    http.expectNone((request) => request.method === 'DELETE');
    history([{ items: [{ productId: '10' }] }], [{ items: [{ productId: '11' }] }]);
    const deletion = http.expectOne(productUrl);
    expect(deletion.request.method).toBe('DELETE');
    deletion.flush({ id: '1' });
    expect(completed).toBe(true);
  });

  it('checks history again on a second attempt and catches newly created orders', () => {
    service.removeIfUnused('1').subscribe();
    history([], []);
    http.expectOne(productUrl).flush({ id: '1' });
    let blocked = false;
    service.removeIfUnused('1').subscribe({ error: () => blocked = true });
    history([{ items: [{ productId: '1' }] }], []);
    expect(blocked).toBe(true);
    http.expectNone((request) => request.method === 'DELETE');
  });
});
