import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { accountSession } from '@core/auth/account-access.testing';
import { AuthService } from '@core/auth/auth.service';
import { AiModule } from '../ai-module';
import { EquipmentAiPage } from './equipment-ai-page';
import { EquipmentAiService } from '../data-access/equipment-ai.service';
import { ProductService } from '../../marketplace/data-access/product.service';
import { SellerProductService } from '../../seller/data-access/seller-product.service';
import { EventsService } from '../../events/data-access/events.service';
import { CartService } from '../../shop/data-access/cart.service';
import { Product } from '../../marketplace/data-access/marketplace.models';
import { EquipmentAiResult } from '../data-access/equipment-ai.models';

const product = {
  id: '1',
  name: 'Chair',
  offerType: 'sale',
  stockVerified: true,
  quantity: 5,
} as Product;
const analysis = (): EquipmentAiResult => ({
  summary: 'Chairs',
  warnings: [],
  needs: [],
  offers: [
    {
      product,
      quantity: 2,
      unitPrice: 10,
      total: 20,
      delivery: 0,
      deposit: 0,
      sufficient: true,
      available: 5,
      reason: '',
    },
  ],
});

describe('Equipment AI result context', () => {
  let session: ReturnType<typeof accountSession>;
  let api: {
    run: ReturnType<typeof vi.fn>;
    models: ReturnType<typeof vi.fn>;
    saveResult: ReturnType<typeof vi.fn>;
    history: { mine: ReturnType<typeof vi.fn> };
  };
  let catalog: { getProducts: ReturnType<typeof vi.fn>; getProduct: ReturnType<typeof vi.fn> };
  let cart: { items: ReturnType<typeof vi.fn>; add: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    session = accountSession('customer', '25');
    api = {
      run: vi.fn(async () => analysis()),
      models: vi.fn(() => of({ models: [] })),
      saveResult: vi.fn(async () => {}),
      history: { mine: vi.fn(() => of([])) },
    };
    catalog = { getProducts: vi.fn(() => of([product])), getProduct: vi.fn(() => of(product)) };
    cart = { items: vi.fn(() => []), add: vi.fn(async () => {}) };
    TestBed.configureTestingModule({
      imports: [AiModule],
      providers: [
        { provide: AuthService, useValue: session.auth },
        { provide: EquipmentAiService, useValue: api },
        { provide: ProductService, useValue: catalog },
        { provide: SellerProductService, useValue: {} },
        { provide: EventsService, useValue: { listByUser: () => of([]) } },
        { provide: CartService, useValue: cart },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { data: { mode: 'recommend' }, queryParamMap: convertToParamMap({}) },
          },
        },
      ],
    });
  });
  it('distinguishes a missing model from an unreachable service', async () => {
    const { page: p } = await page();
    api.models.mockReturnValue(of({ models: [{ name: 'another-model' }] }));
    await p.checkModel();
    expect(p.modelState()).toBe('missing');
    api.models.mockReturnValue(of({ models: [{ name: p.requiredModel }] }));
    await p.checkModel();
    expect(p.modelState()).toBe('ready');
    api.models.mockImplementation(() => { throw new Error('offline'); });
    await p.checkModel();
    expect(p.modelState()).toBe('offline');
  });
  it('explains invalid inspection quantities before allowing a save', async () => {
    const { page: p } = await page();
    p.products.set([{ ...product, totalQuantity: 5 }]); p.input.productId = '1';
    p.inspectionLocation = 'Warehouse';
    p.inspectionQuantity = 6;
    expect(p.inspectionValidation).toContain('cannot exceed');
    p.inspectionQuantity = 1.5;
    expect(p.inspectionValidation).toContain('whole');
    p.inspectionQuantity = 1;
    expect(p.inspectionValidation).toBe('');
  });
  async function page() {
    const fixture = TestBed.createComponent(EquipmentAiPage);
    const page = fixture.componentInstance;
    fixture.detectChanges();
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    await fixture.whenStable();
    return { fixture, page };
  }
  it('shows actual item photos under each suggested need without duplicating cards below', async () => {
    const { fixture, page: p } = await page();
    const result = analysis();
    result.needs = [
      { name: 'Chair', quantity: 2, categoryId: null, keywords: [] },
      { name: 'Desk', quantity: 1, categoryId: null, keywords: [] },
    ];
    result.offers[0].need = 'Chair';
    result.offers[0].product = { ...product, imageUrl: 'https://example.test/chair.jpg' };
    p.result.set(result);
    await fixture.whenStable();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelectorAll('.equipment-need')).toHaveLength(2);
    expect(root.querySelectorAll('app-equipment-match-card')).toHaveLength(1);
    expect(root.querySelector('.equipment-need img')?.getAttribute('src')).toBe(
      'https://example.test/chair.jpg',
    );
    expect(root.querySelectorAll('.equipment-need')[1].textContent).toContain(
      'No matching published product',
    );
    expect(root.querySelectorAll('.equipment-need')[1].querySelector('img')).toBeNull();
  });
  it('keeps an immutable analysis input and clears old offers when the form changes', async () => {
    const { page: p } = await page();
    p.input.request = 'Chairs';
    await p.run();
    p.input.quantity = 10;
    expect(p.analysisInput()?.quantity).toBe(1);
    p.invalidate();
    expect(p.result()).toBeNull();
    expect(p.analysisInput()).toBeNull();
  });
  it('retries history using the analyzed input instead of subsequently edited fields', async () => {
    const { page: p } = await page();
    p.input.request = 'Original';
    await p.run();
    p.input.request = 'Edited';
    await p.saveHistory();
    expect(api.saveResult.mock.calls[0][1].request).toBe('Original');
  });
  it('rechecks sale stock including existing cart quantities before adding an offer', async () => {
    const { page: p } = await page();
    await p.run();
    const offer = p.result()!.offers[0];
    cart.items.mockReturnValue([{ productId: '1', offerType: 'sale', quantity: 4 }]);
    await p.add(offer);
    expect(cart.add).not.toHaveBeenCalled();
    expect(p.error()).toContain('no longer available');
    cart.items.mockReturnValue([]);
    await p.add(offer);
    expect(cart.add).toHaveBeenCalledWith('1', 2, null);
  });
  it('clears results and account-specific lists when the signed-in account changes', async () => {
    const { fixture, page: p } = await page();
    await p.run();
    expect(p.result()).not.toBeNull();
    session.user.update((user) => ({ ...user!, id: 'other' }));
    await fixture.whenStable();
    expect(p.result()).toBeNull();
    expect(p.products()).toEqual([]);
    expect(p.history()).toEqual([]);
  });
  it('ignores a late inference result after the user leaves the page', async () => {
    const { page: p } = await page();
    let finish!: (value: EquipmentAiResult) => void;
    api.run.mockReturnValue(
      new Promise<EquipmentAiResult>((resolve) => {
        finish = resolve;
      }),
    );
    const running = p.run();
    p.ngOnDestroy();
    finish(analysis());
    await running;
    expect(p.result()).toBeNull();
  });
});
