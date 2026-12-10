import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, throwError } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { CompaniesApiService } from '@core/api/companies-api.service';
import { ProductStockService } from '@core/api/product-stock.service';
import { SellerProductService } from './seller-product.service';
import { Product } from '../../marketplace/data-access/marketplace.models';

describe('Seller product writes', () => {
  const draft = {
    name: 'Chairs',
    description: 'Event chairs',
    categoryId: '1',
    companyId: 'c1',
    status: 'active',
    offerType: 'sale',
    quantity: 5,
    totalQuantity: 5,
    soldQuantity: 0,
    rentedQuantity: 0,
    salePrice: 20,
    weeklyRentalPrice: 0,
    deliveryFee: 0,
    securityDeposit: 0,
    clientRequestId: 'form-1',
  } as Product;
  let saved: Product[];
  let service: SellerProductService;
  const post = vi.fn();
  const put = vi.fn();
  const get = vi.fn();
  const stockView = vi.fn();
  beforeEach(() => {
    saved = [];
    post.mockReset();
    put.mockReset();
    get.mockReset();
    get.mockReturnValue(of(saved));
    stockView.mockReset();
    post.mockImplementation((_url, body) => {
      const product = { ...body, id: '1' };
      saved.push(product);
      return of(product);
    });
    stockView.mockReturnValue(throwError(() => new Error('Stock lookup unavailable')));
    TestBed.configureTestingModule({
      providers: [
        { provide: HttpClient, useValue: { get, post, put } },
        {
          provide: AuthService,
          useValue: {
            ready: Promise.resolve(),
            profile: () => ({ id: 'owner', role: 'equipmentOwner' }),
            requireAccount: () => ({id:'owner',role:'equipmentOwner',status:'active'}),
          },
        },
        {
          provide: CompaniesApiService,
          useValue: { getByOwner: () => of({ id: 'c1', name: 'Company', status: 'approved' }) },
        },
        { provide: ProductStockService, useValue: { view: stockView } },
      ],
    });
    service = TestBed.inject(SellerProductService);
  });
  it('keeps a successful product creation successful even if an unrelated stock lookup is unavailable', async () => {
    await expect(firstValueFrom(service.addProduct(draft))).resolves.toMatchObject({
      id: '1',
      name: 'Chairs',
    });
    expect(stockView).not.toHaveBeenCalled();
  });
  it('does not create the same product twice when the same form request is retried', async () => {
    await firstValueFrom(service.addProduct(draft));
    await firstValueFrom(service.addProduct(draft));
    expect(post).toHaveBeenCalledTimes(1);
    expect(saved).toHaveLength(1);
  });
  it('continues creating a product when MockAPI returns 404 for an empty duplicate lookup', async () => {
    get.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404 })));
    await expect(firstValueFrom(service.addProduct(draft))).resolves.toMatchObject({
      id: '1',
      name: 'Chairs',
    });
    expect(post).toHaveBeenCalledTimes(1);
  });
  it('does not allow archiving a suspended product to bypass moderation', async () => {
    vi.spyOn(service, 'getProduct').mockReturnValue(of({ ...draft, id: '1', status: 'suspended' }));
    await expect(firstValueFrom(service.deleteProduct('1'))).rejects.toThrow('moderation');
    expect(put).not.toHaveBeenCalled();
  });
});
