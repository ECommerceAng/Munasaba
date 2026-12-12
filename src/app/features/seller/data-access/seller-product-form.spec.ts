import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AiSessionsApiService } from '@core/api/ai-sessions-api.service';
import { CompaniesApiService } from '@core/api/companies-api.service';
import { ProductStockService } from '@core/api/product-stock.service';
import { AuthService } from '@core/auth/auth.service';
import { of } from 'rxjs';
import { EquipmentAiService } from '../../ai/data-access/equipment-ai.service';
import { EquipmentPhotoService } from '../../ai/data-access/equipment-photo.service';
import type { Product } from '../../marketplace/data-access/marketplace.models';
import { ProductService } from '../../marketplace/data-access/product.service';
import { ManageProductsComponent } from '../pages/manage-products/manage-products';
import { SellerModule } from '../seller-module';

describe('Seller product form', () => {
  const company = { id: 'c1', name: 'Demo equipment', status: 'approved' };
  const category = { id: 'chairs', name: 'Chairs', type: 'product' };
  const existingProduct = (offerType: Product['offerType']): Product => ({
    id: 'existing', name: 'Existing chair', description: 'Folding chair', companyId: company.id,
    company: company.name, categoryId: category.id, category: category.name, status: 'active',
    offerType, quantity: 5, totalQuantity: 5, soldQuantity: 0, rentedQuantity: 0,
    salePrice: offerType === 'sale' ? 30 : 0, dailyRentalPrice: offerType === 'rent' ? 4 : 0,
    weeklyRentalPrice: 0, deliveryFee: 5, location: 'Amman', condition: 'good', rating: 0,
    imageUrl: '', rentalTerms: { minimumDays: 1 },
    ...(offerType === 'rent' ? { securityDeposit: 75 } : {}),
  });

  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['add', 'sale'], ['add', 'rent'], ['edit', 'sale'], ['edit', 'rent'],
  ] as const)('%s a %s product without asking for a deposit amount', async (mode, offerType) => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const products = mode === 'edit' ? [existingProduct(offerType)] : [];
    const post = vi.fn((_url: string, payload: Product) => of({ ...payload, id: 'new' }));
    const put = vi.fn((_url: string, payload: Product) => of({ ...payload, id: 'existing' }));
    TestBed.configureTestingModule({
      imports: [SellerModule],
      providers: [
        provideRouter([]),
        { provide: HttpClient, useValue: { get: () => of(products), post, put } },
        { provide: AuthService, useValue: { ready: Promise.resolve(), requireAccount: () => ({ id: 'owner' }) } },
        { provide: CompaniesApiService, useValue: { getByOwner: () => of(company) } },
        { provide: ProductStockService, useValue: { view: (items: Product[]) => of(items) } },
        { provide: ProductService, useValue: { getCategories: () => of([category]) } },
        { provide: AiSessionsApiService, useValue: {} },
        { provide: EquipmentAiService, useValue: {} },
        { provide: EquipmentPhotoService, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(ManageProductsComponent);
    const page: HTMLElement = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    const form = page.querySelector('form')!;
    const tools = page.querySelector('app-product-ai-tools')!;
    expect(tools).not.toBeNull();
    expect(Array.from(tools.querySelectorAll('[data-tool]')).map(card => card.getAttribute('data-tool'))).toEqual(['seller', 'enhance', 'condition', 'pricing']);
    expect(tools.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const fill = async (name: string, value: string) => {
      const field = form.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
      field.value = value;
      const event = field.tagName === 'SELECT' ? 'change' : 'input';
      field.dispatchEvent(new Event(event, { bubbles: true }));
      fixture.detectChanges();
      await fixture.whenStable();
    };

    if (mode === 'edit') {
      const edit = await vi.waitFor(() => {
        fixture.detectChanges();
        const button = page.querySelector<HTMLButtonElement>('.row-actions button');
        expect(button).not.toBeNull();
        return button!;
      });
      edit.click();
      fixture.detectChanges();
      await fixture.whenStable();
    } else {
      await fill('categoryId', category.id);
      await fill('description', 'Folding chair');
      await fill('quantity', '5');
    }
    await fill('name', 'Updated chair');
    await fill('offerType', offerType);
    if (offerType === 'rent') {
      await fill('dailyRentalPrice', '8');
      expect(form.textContent).toContain('25%');
    } else {
      await fill('salePrice', '32');
      expect(form.textContent).not.toContain('25%');
    }
    expect(form.querySelector('[name="deposit"]')).toBeNull();
    expect(form.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false);
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(fixture.componentInstance.message()).toBe(
      mode === 'add' ? 'Product added.' : 'Product updated.',
    ));
    const write = mode === 'add' ? post : put;
    expect(write).toHaveBeenCalledExactlyOnceWith(expect.any(String), expect.objectContaining({
      name: 'Updated chair', offerType, companyId: company.id,
      salePrice: offerType === 'sale' ? 32 : 0, dailyRentalPrice: offerType === 'rent' ? 8 : 0,
    }));
    if (mode === 'add') expect(write.mock.calls[0][1]).not.toHaveProperty('securityDeposit');
  });
});
