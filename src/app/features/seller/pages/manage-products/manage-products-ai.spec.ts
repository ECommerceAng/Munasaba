import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { AiSessionsApiService } from '@core/api/ai-sessions-api.service';
import { EquipmentAiService } from '../../../ai/data-access/equipment-ai.service';
import { ProductService } from '../../../marketplace/data-access/product.service';
import { SellerProductService } from '../../data-access/seller-product.service';
import { ManageProductsComponent } from './manage-products';

describe('AI handoff into the product form', () => {
  let page: ManageProductsComponent;
  let session: any;
  let seller: any;
  let photos: any;
  let params: any;
  beforeEach(() => {
    params = convertToParamMap({ aiSession: 'analysis-1' });
    session = { featureType: 'seller-assistant', input: { productId: '' }, output: { draft: {
      name: 'Crossback chair', description: 'Visible crossback and white cushion', condition: 'new', categoryId: 'chairs',
      specifications: {}, keywords: [], suggestedPrice: 30, offerType: 'sale',
    } } };
    seller = { ownedCompany: async () => ({ id: 'company-1' }), addProduct: vi.fn(),
      getProduct: () => of({ id: 'p1', companyId: 'company-1', name: 'Original', condition: 'used', offerType: 'sale',
        imageUrl: 'https://example.test/original.jpg', salePrice: 20, quantity: 5, totalQuantity: 5, specifications: {} }) };
    photos = { takePhoto: vi.fn(() => 'data:image/jpeg;base64,AAAA') };
    TestBed.configureTestingModule({ providers: [{ provide: EquipmentAiService, useValue: photos }] });
    page = TestBed.runInInjectionContext(() => new ManageProductsComponent(
      seller as SellerProductService,
      { getCategories: () => of([{ id: 'chairs', name: 'Chairs' }]) } as ProductService,
      { snapshot: { get queryParamMap() { return params; } } } as ActivatedRoute,
      { getMine: () => of(session) } as unknown as AiSessionsApiService,
    ));
  });

  it('keeps newness unconfirmed, attaches the temporary image and does not publish', async () => {
    await page['applyAiSession']('analysis-1');
    expect(page.form.condition).toBe('');
    expect(page.form.status).toBe('draft');
    expect(page.form.name).toBe('Crossback chair');
    expect(page.form.imageUrl).toBe('data:image/jpeg;base64,AAAA');
    expect(page.photos()).toEqual(['data:image/jpeg;base64,AAAA']);
    expect(seller.addProduct).not.toHaveBeenCalled();
    expect(photos.takePhoto).toHaveBeenCalledWith('analysis-1', '');
  });

  it('attaches an enhanced photo to the existing product without changing its confirmed condition or price', async () => {
    params = convertToParamMap({ aiSession: 'analysis-1', productId: 'p1' });
    session = { featureType: 'image-enhancer', input: { productId: 'p1' }, output: {} };
    await page['applyAiSession']('analysis-1');
    expect(page.form.name).toBe('Original');
    expect(page.form.condition).toBe('used');
    expect(page.form.salePrice).toBe(20);
    expect(page.form.quantity).toBe(5);
    expect(page.form.imageUrl).toBe('data:image/jpeg;base64,AAAA');
    expect(page.photos()[0]).toBe('data:image/jpeg;base64,AAAA');
  });

  it('rejects handoff to a different product', async () => {
    params = convertToParamMap({ productId: 'another-product' });
    await page['applyAiSession']('analysis-1');
    expect(page.error()).toContain('different product');
    expect(photos.takePhoto).not.toHaveBeenCalled();
  });

  it('blocks publishing an AI draft when the actual condition is not confirmed', async () => {
    await page['applyAiSession']('analysis-1');
    page.form.status = 'active';
    page.save();
    expect(page.error()).toContain('actual equipment condition');
    expect(seller.addProduct).not.toHaveBeenCalled();
  });
});
