import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AdminCategoriesService } from './admin-categories.service';
import { environment } from '../../../../environments/environment';

describe('AdminCategoriesService', () => {
  let service: AdminCategoriesService;
  let http: HttpTestingController;
  const api = environment.api;
  const url = `${api.admin}/categories`;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AdminCategoriesService); http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  function usage(options: { categories?: unknown; products?: unknown; services?: unknown; orders?: unknown; rentals?: unknown } = {}) {
    http.expectOne(url).flush((options.categories ?? [{ id: '1', type: 'product', parentId: null }]) as object);
    http.expectOne(`${api.marketplace}/products`).flush((options.products ?? []) as object);
    http.expectOne(`${api.services}/services`).flush((options.services ?? []) as object);
    http.expectOne(`${api.checkout}/orders`).flush((options.orders ?? []) as object);
    http.expectOne(`${api.rentals}/rentals`).flush((options.rentals ?? []) as object);
  }

  it.each(['orders', 'rentals'])('blocks categories referenced by customer %s, regardless of status', (source) => {
    let message = '';
    service.removeIfUnused('1').subscribe({ error: (error) => message = error.message });
    usage({ products: [{ id: '5', categoryId: 1 }], [source]: [{ status: 'cancelled', items: [{ productId: 5 }] }] });
    expect(message).toContain('customer order or rental');
    http.expectNone((request) => request.method === 'DELETE');
  });

  it('protects historical category snapshots even if a product has moved categories', () => {
    let blocked = false;
    service.removeIfUnused('1').subscribe({ error: () => blocked = true });
    usage({ products: [{ id: '5', categoryId: '2' }], orders: [{ items: [{ productId: '5', categoryId: '1' }] }] });
    expect(blocked).toBe(true); http.expectNone((request) => request.method === 'DELETE');
  });

  it.each([
    { products: [{ id: '5', categoryId: '1' }] },
    { services: [{ id: '6', categoryId: '1' }] },
    { categories: [{ id: '1', type: 'product', parentId: null }, { id: '2', type: 'product', parentId: '1' }] },
    { orders: [{ items: [{ productId: 'missing' }] }] },
    { orders: [{ items: 'invalid' }] },
    { products: [{ id: '5', categoryId: null }] },
  ])('blocks in-use categories or unverifiable references (%#)', (data) => {
    let blocked = false;
    service.removeIfUnused('1').subscribe({ error: () => blocked = true });
    usage(data);
    expect(blocked).toBe(true); http.expectNone((request) => request.method === 'DELETE');
  });

  it('does not delete if a required API is unavailable', () => {
    let blocked = false;
    service.removeIfUnused('1').subscribe({ error: () => blocked = true });
    http.expectOne(url).flush([{ id: '1', type: 'product' }]);
    http.expectOne(`${api.marketplace}/products`).flush([]);
    http.expectOne(`${api.services}/services`).flush([]);
    http.expectOne(`${api.rentals}/rentals`).flush([]);
    http.expectOne(`${api.checkout}/orders`).flush({}, { status: 500, statusText: 'Unavailable' });
    expect(blocked).toBe(true); http.expectNone((request) => request.method === 'DELETE');
  });

  it('deletes only after complete fresh checks with exact category IDs', () => {
    service.removeIfUnused('1').subscribe();
    http.expectNone((request) => request.method === 'DELETE');
    usage({ products: [{ id: '5', categoryId: '10' }], orders: [{ items: [{ productId: '5' }] }] });
    const request = http.expectOne(`${url}/1`);
    expect(request.request.method).toBe('DELETE'); request.flush({ id: '1' });
    let blocked = false;
    service.removeIfUnused('1').subscribe({ error: () => blocked = true });
    usage({ products: [{ id: '5', categoryId: '1' }] });
    expect(blocked).toBe(true); http.expectNone((next) => next.method === 'DELETE');
  });

  it('initializes all fields when creating a category', () => {
    const changes = { name: 'Furniture', nameAr: '', slug: 'furniture', description: '', type: 'product', isActive: true, sortOrder: 0 };
    service.create(changes).subscribe();
    const request = http.expectOne(url);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ ...changes, parentId: null, image: '', icon: '', createdAt: expect.any(String) });
    request.flush({ ...request.request.body, id: '1' });
  });
});
