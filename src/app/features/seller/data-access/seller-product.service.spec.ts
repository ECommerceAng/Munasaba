import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, throwError } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { CompaniesApiService } from '@core/api/companies-api.service';
import { ProductStockService } from '@core/api/product-stock.service';
import { SellerProductService } from './seller-product.service';
import { Product } from '../../marketplace/data-access/marketplace.models';
import { EquipmentPdfStorageService } from '../../ai/data-access/equipment-pdf-storage.service';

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
  const get = vi.fn();
  const put = vi.fn();
  const stockView = vi.fn();
  const refresh = vi.fn();
  beforeEach(() => {
    saved = [];
    post.mockReset();
    get.mockReset();
    put.mockReset();
    stockView.mockReset();
    refresh.mockReset();
    refresh.mockResolvedValue('https://res.cloudinary.com/demo/report.pdf');
    get.mockImplementation(() => of(saved));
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
            requireAccount: () => ({ id: 'owner', role: 'equipmentOwner', status: 'active' }),
          },
        },
        {
          provide: CompaniesApiService,
          useValue: { getByOwner: () => of({ id: 'c1', name: 'Company', status: 'approved' }) },
        },
        { provide: ProductStockService, useValue: { view: stockView } },
        { provide: EquipmentPdfStorageService, useValue: { refresh } },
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
  it('refreshes an existing report after a successful edit and preserves its printed URL', async () => {
    const previous = 'https://res.cloudinary.com/demo/raw/upload/fl_attachment/v1/report.pdf';
    const current = {
      ...draft,
      id: '1',
      specifications: { _inventoryTracking: { reportUrl: previous } },
    } as Product;
    vi.spyOn(service, 'getProduct').mockReturnValue(of(current));
    put.mockImplementation((_url, body) => of({ ...body, id: '1' }));
    await firstValueFrom(
      service.updateProduct('1', {
        ...current,
        name: 'Updated chair',
        specifications: { _inventoryTracking: { reportUrl: 'https://wrong.example/new.pdf' } },
      }),
    );
    expect(refresh).toHaveBeenCalledExactlyOnceWith('1');
    expect(put.mock.calls[0][1].specifications._inventoryTracking.reportUrl).toBe(previous);
  });
  it('keeps saved equipment changes successful and shows a retry warning if PDF refresh fails', async () => {
    const current = {
      ...draft,
      id: '1',
      specifications: { _inventoryTracking: { reportUrl: 'https://example.test/report.pdf' } },
    } as Product;
    vi.spyOn(service, 'getProduct').mockReturnValue(of(current));
    put.mockImplementation((_url, body) => of({ ...body, id: '1' }));
    refresh.mockRejectedValue(new Error('Cloudinary unavailable'));
    await expect(
      firstValueFrom(service.updateProduct('1', { ...current, name: 'Saved chair' })),
    ).resolves.toMatchObject({ name: 'Saved chair' });
    expect(service.pdfWarning()).toContain('changes were saved');
    expect(put).toHaveBeenCalledTimes(1);
  });
  it('does not publish another PDF when only storing its link, preventing a refresh loop', async () => {
    const current = {
      ...draft,
      id: '1',
      specifications: { _inventoryTracking: { reportUrl: 'https://example.test/report.pdf' } },
    } as Product;
    vi.spyOn(service, 'getProduct').mockReturnValue(of(current));
    put.mockImplementation((_url, body) => of({ ...body, id: '1' }));
    await firstValueFrom(service.updateProduct('1', current, false));
    expect(refresh).not.toHaveBeenCalled();
  });
  it('does not create the same product twice when the same form request is retried', async () => {
    await firstValueFrom(service.addProduct(draft));
    await firstValueFrom(service.addProduct(draft));
    expect(post).toHaveBeenCalledTimes(1);
    expect(saved).toHaveLength(1);
  });
  it('creates once after MockAPI returns 404 for an unmatched request, then reuses it on retry', async () => {
    get.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404 })));
    await expect(firstValueFrom(service.addProduct(draft))).resolves.toMatchObject({ id: '1' });
    expect(get).toHaveBeenCalledWith(expect.any(String), {
      params: { companyId: 'c1', clientRequestId: 'form-1' },
    });
    await firstValueFrom(service.addProduct(draft));
    expect(post).toHaveBeenCalledTimes(1);
    expect(saved).toHaveLength(1);
  });
  it('does not create a product when the duplicate check fails for another reason', async () => {
    const error = new HttpErrorResponse({ status: 500 });
    get.mockReturnValueOnce(throwError(() => error));
    await expect(firstValueFrom(service.addProduct(draft))).rejects.toBe(error);
    expect(post).not.toHaveBeenCalled();
  });
  it('still reports a failed product POST instead of treating its 404 as success', async () => {
    const error = new HttpErrorResponse({ status: 404 });
    post.mockReturnValueOnce(throwError(() => error));
    await expect(firstValueFrom(service.addProduct(draft))).rejects.toBe(error);
    expect(post).toHaveBeenCalledTimes(1);
  });
  it('does not allow archiving a suspended product to bypass moderation', async () => {
    vi.spyOn(service, 'getProduct').mockReturnValue(of({ ...draft, id: '1', status: 'suspended' }));
    await expect(firstValueFrom(service.deleteProduct('1'))).rejects.toThrow('moderation');
    expect(put).not.toHaveBeenCalled();
  });
});
