import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Product } from '../../features/marketplace/data-access/marketplace.models';
import { ProductStockService } from './product-stock.service';
import { ProductService } from '../../features/marketplace/data-access/product.service';
import { CompaniesApiService } from './companies-api.service';
import { AuthService } from '../auth/auth.service';
import { accountSession } from '../auth/account-access.testing';
import { ReviewService } from '../../features/account/data-access/review.service';

describe('Catalog stock verification failure', () => {
  let http: HttpTestingController;
  let stock: ProductStockService;
  const products = [{ id: 'p1', name: 'Chair', totalQuantity: 10, quantity: 10 } as Product];
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: accountSession().auth },
        { provide: ReviewService, useValue: {} },
        {
          provide: CompaniesApiService,
          useValue: { getApproved: () => of([{ id: 'c1', name: 'Approved company' }]) },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    stock = TestBed.inject(ProductStockService);
  });
  afterEach(() => http.verify({ ignoreCancelled: true }));
  it('keeps public cards visible but marks their stock unverified when transactions fail', async () => {
    const result = firstValueFrom(stock.view(products, true));
    http.expectOne(environment.apiUrls.rentals).flush([]);
    http
      .expectOne(environment.apiUrls.orders)
      .flush('Unavailable', { status: 503, statusText: 'Unavailable' });
    expect(await result).toMatchObject([{ id: 'p1', quantity: 0, stockVerified: false }]);
  });
  it('does not allow seller inventory to present stale stock as verified', async () => {
    const result = firstValueFrom(stock.view(products));
    const denied = expect(result).rejects.toThrow();
    http.expectOne(environment.apiUrls.rentals).flush([]);
    http
      .expectOne(environment.apiUrls.orders)
      .flush('Unavailable', { status: 503, statusText: 'Unavailable' });
    await denied;
  });
  it('keeps active approved-company products visible when category lookup fails, preserving moderation', async () => {
    const result = firstValueFrom(TestBed.inject(ProductService).getProducts());
    const base = {
      name: 'Chair',
      companyId: 'c1',
      categoryId: 'chairs',
      status: 'active',
      offerType: 'sale',
      totalQuantity: 10,
      quantity: 10,
    };
    http.expectOne(environment.apiUrls.products).flush([
      {
        ...base,
        id: '1',
        specifications: { color: 'white', _inventoryTracking: { location: 'Private warehouse' } },
      },
      { ...base, id: '2' },
      { ...base, id: '3', status: 'draft' },
      { ...base, id: '4', status: 'suspended' },
      { ...base, id: '5', status: 'random' },
      { ...base, id: '6', companyId: 'unapproved' },
      { ...base, id: '7', name: '' },
    ]);
    http
      .expectOne(environment.apiUrls.categories)
      .flush('Unavailable', { status: 503, statusText: 'Unavailable' });
    http.expectOne(environment.apiUrls.orders).flush([]);
    http.expectOne(environment.apiUrls.rentals).flush([]);
    const visible = await result;
    expect(visible.map((p) => p.id)).toEqual(['2', '1']);
    expect(visible[1].company).toBe('Approved company');
    expect(visible[1].specifications).toEqual({ color: 'white' });
    expect(visible.every((p) => p.stockVerified)).toBe(true);
  });
});
