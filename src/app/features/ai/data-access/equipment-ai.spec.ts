import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { AiService, LocalAiResponseError } from '@core/ai/ai.service';
import { AuthService } from '@core/auth/auth.service';
import { accountSession } from '@core/auth/account-access.testing';
import { AiSessionsApiService } from '@core/api/ai-sessions-api.service';
import { OrdersApiService } from '@core/api/orders-api.service';
import { ProductService } from '../../marketplace/data-access/product.service';
import { Product, publicSpecifications } from '../../marketplace/data-access/marketplace.models';
import { SellerProductService } from '../../seller/data-access/seller-product.service';
import { RentalService } from '../../rentals/data-access/rental.service';
import { EventsService } from '../../events/data-access/events.service';
import { CartService } from '../../shop/data-access/cart.service';
import { EquipmentAiService } from './equipment-ai.service';
import {
  EquipmentAiInput,
  assetCode,
  assetTrackingUrl,
  trackingFor,
  medianPrice,
  parseNeeds,
  positiveUnits,
  productFromAssetCode,
  matchEquipment,
  requestedEquipmentQuantity,
} from './equipment-ai.models';

const product = (id = 'p1', overrides: Partial<Product> = {}): Product => ({
  id,
  companyId: 'c1',
  categoryId: 'chairs',
  name: 'Event chair',
  description: 'White event chair',
  company: 'Actual company',
  category: 'Chairs',
  location: 'Amman',
  imageUrl: '',
  salePrice: 25,
  dailyRentalPrice: 2,
  weeklyRentalPrice: 10,
  quantity: 10,
  totalQuantity: 10,
  soldQuantity: 0,
  rentedQuantity: 0,
  condition: 'good',
  rating: 0,
  offerType: 'sale',
  status: 'active',
  stockVerified: true,
  ...overrides,
});
const input = (): EquipmentAiInput => ({
  request: 'Chairs for an event',
  guests: 10,
  quantity: 2,
  offerType: 'sale',
  budget: null,
  startDate: '',
  endDate: '',
  eventId: null,
  productId: '',
  selectedIds: [],
  language: 'en',
});

describe('Equipment AI validates model suggestions against actual records', () => {
  let session: ReturnType<typeof accountSession>;
  let model: { localJson: ReturnType<typeof vi.fn> };
  let history: { save: ReturnType<typeof vi.fn> };
  let seller: {
    getProduct: ReturnType<typeof vi.fn>;
    updateProduct: ReturnType<typeof vi.fn>;
    ownedCompany: ReturnType<typeof vi.fn>;
  };
  let rentals: {
    loadProduct: ReturnType<typeof vi.fn>;
    loadReservations: ReturnType<typeof vi.fn>;
    loadRentableProducts: ReturnType<typeof vi.fn>;
    listRentals: ReturnType<typeof vi.fn>;
    updateRentalStatus: ReturnType<typeof vi.fn>;
  };
  let api: EquipmentAiService;
  let catalog: {
    getProducts: ReturnType<typeof vi.fn>;
    getCategories: ReturnType<typeof vi.fn>;
    getReviews: ReturnType<typeof vi.fn>;
  };
  let cartItems = signal<any[]>([]);
  beforeEach(() => {
    session = accountSession();
    cartItems = signal([]);
    catalog = {
      getProducts: vi.fn(() => of([product(), product('p2', { salePrice: 45 })])),
      getCategories: vi.fn(() => of([{ id: 'chairs', name: 'Chairs', type: 'product' }])),
      getReviews: vi.fn(() => of([])),
    };
    model = {
      localJson: vi.fn().mockResolvedValue({
        data: {
          summary: 'Actual equipment',
          needs: [{ name: 'Chair', quantity: 2, categoryId: 'chairs', keywords: ['chair'] }],
        },
        model: 'local-test',
        processingTimeMs: 1,
      }),
    };
    history = { save: vi.fn().mockReturnValue(of({ id: 'saved' })) };
    seller = {
      getProduct: vi.fn().mockReturnValue(of(product())),
      updateProduct: vi.fn().mockImplementation((id, p) => of(p)),
      ownedCompany: vi.fn().mockResolvedValue({ id: 'c1' }),
    };
    rentals = {
      loadProduct: vi.fn(),
      loadRentableProducts: vi.fn().mockReturnValue(of([])),
      loadReservations: vi.fn().mockReturnValue(of([])),
      listRentals: vi.fn().mockReturnValue(of([])),
      updateRentalStatus: vi.fn().mockReturnValue(of({id:'r1',rentalStatus:'delivered'})),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: session.auth },
        { provide: CartService, useValue: { items: cartItems } },
        { provide: AiService, useValue: model },
        { provide: AiSessionsApiService, useValue: history },
        {
          provide: ProductService,
          useValue: catalog,
        },
        { provide: SellerProductService, useValue: seller },
        { provide: RentalService, useValue: rentals },
        { provide: OrdersApiService, useValue: { mine: () => Promise.resolve([]) } },
        {
          provide: EventsService,
          useValue: {
            get: () => throwError(() => new Error('This event does not belong to your account.')),
          },
        },
      ],
    });
    api = TestBed.inject(EquipmentAiService);
  });
  const answer = (data: object) =>
    model.localJson.mockResolvedValue({ data, model: 'local-test', processingTimeMs: 1 });
  const owner = () => session.user.update((u) => ({ ...u!, role: 'equipmentOwner' }));
  it('prices a new form draft using real comparable listings without inventing its own history', async () => {
    owner();
    const draft = product(undefined, { id: undefined, quantity: 8 });
    const result = await api.run('pricing', input(), undefined, draft);
    expect(result.pricing).toMatchObject({ suggested: 35, sampleCount: 2, historicalBookings: 0, confirmedUnits: 0 });
    expect(seller.getProduct).not.toHaveBeenCalled();
    expect(rentals.listRentals).not.toHaveBeenCalled();
    expect(seller.updateProduct).not.toHaveBeenCalled();
    expect(result.warnings.join(' ')).toContain('new product');
  });
  it('rejects a pricing form draft tied to a different product', async () => {
    owner();
    await expect(api.run('pricing', { ...input(), productId: 'p1' }, undefined, product('foreign'))).rejects.toThrow('different product');
    expect(model.localJson).not.toHaveBeenCalled();
  });
  it('uses peak overlapping rental units and the actual weekly rate for the selected pricing period', async () => {
    owner();
    seller.getProduct.mockReturnValue(of(product('p1', { offerType: 'rent', dailyRentalPrice: 10, weeklyRentalPrice: 50, totalQuantity: 20 })));
    catalog.getProducts.mockReturnValue(of([product('p2', { offerType: 'rent', dailyRentalPrice: 8 })]));
    rentals.listRentals.mockReturnValue(of([
      { companyId: 'c1', rentalStatus: 'approved', startDate: '2099-12-11', endDate: '2099-12-12', items: [{ productId: 'p1', quantity: 2 }] },
      { companyId: 'c1', rentalStatus: 'approved', startDate: '2099-12-13', endDate: '2099-12-14', items: [{ productId: 'p1', quantity: 3 }] },
      { companyId: 'foreign', rentalStatus: 'approved', startDate: '2099-12-11', endDate: '2099-12-18', items: [{ productId: 'p1', quantity: 100 }] },
    ]));
    const result = await api.run('pricing', { ...input(), productId: 'p1', startDate: '2099-12-11', endDate: '2099-12-18' });
    expect(result.pricing).toMatchObject({ reservedUnits: 3, rentalDays: 7, currentPeriodRentalCost: 50, historicalBookings: 0 });
    expect(JSON.parse(model.localJson.mock.calls[0][1]).seasonalData).toBe(false);
  });
  it('shows only this company and equipment rental records in tracking', async () => {
    owner();
    rentals.listRentals.mockReturnValue(of([
      { id: 'mine', companyId: 'c1', createdAt: '2026-12-11', items: [{ productId: 'p1', quantity: 2 }] },
      { id: 'other-product', companyId: 'c1', items: [{ productId: 'p2', quantity: 2 }] },
      { id: 'foreign', companyId: 'c2', items: [{ productId: 'p1', quantity: 2 }] },
    ]));
    expect((await api.assetRentals('p1')).map((r) => r.id)).toEqual(['mine']);
    expect(rentals.listRentals).toHaveBeenCalledWith({ companyId: 'c1' });
  });
  it('uses the existing owner-scoped rental transaction service for QR handover and return', async () => {
    owner();
    rentals.listRentals.mockReturnValue(of([{id:'r1',companyId:'c1',items:[{productId:'p1',quantity:2}]}]));
    await api.recordAssetRental('p1','r1',{status:'delivered',condition:'good'});
    expect(rentals.updateRentalStatus).toHaveBeenCalledWith('r1','c1',{status:'delivered',condition:'good'});
    await expect(api.recordAssetRental('p1','foreign',{status:'returned',condition:'good',actualReturnDate:'2026-12-11'})).rejects.toThrow('does not include');
    expect(rentals.updateRentalStatus).toHaveBeenCalledTimes(1);
  });
  it('returns only availability reservations belonging to the selected owned equipment', async () => {
    owner();
    rentals.loadReservations.mockReturnValue(of([
      {companyId:'c1',productId:'p1'}, {companyId:'foreign',productId:'p1'}, {companyId:'c1',productId:'other'},
    ]));
    expect(await api.assetReservations('p1')).toEqual([{companyId:'c1',productId:'p1'}]);
  });
  it('uses catalog prices and quantities rather than model-invented offers', async () => {
    answer({
      summary: 'Chairs',
      needs: [
        {
          name: 'Chair',
          quantity: 2,
          categoryId: 'chairs',
          keywords: ['chair'],
          productId: 'invented',
          price: 0.01,
        },
      ],
      offers: [{ id: 'invented' }],
    });
    const result = await api.run('recommend', input());
    expect(result.offers.map((o) => o.product.id)).toEqual(['p1', 'p2']);
    expect(result.offers[0].total).toBe(50);
    expect(result.offers[0].available).toBe(10);
    expect(result.sessionId).toBe('saved');
  });
  it('rejects fractional model quantities', async () => {
    answer({ summary: 'Chairs', needs: [{ name: 'Chair', quantity: 0.75 }] });
    await expect(api.run('recommend', input())).rejects.toThrow('whole numbers');
    expect(history.save).not.toHaveBeenCalled();
  });
  it('blocks seller tools for a customer before invoking the model', async () => {
    await expect(api.run('seller', input(), 'data:image/jpeg;base64,AAAA')).rejects.toThrow('role');
    expect(model.localJson).not.toHaveBeenCalled();
  });
  it('blocks linking somebody else’s event before running inference', async () => {
    await expect(api.run('recommend', { ...input(), eventId: 'foreign' })).rejects.toThrow(
      'does not belong',
    );
    expect(model.localJson).not.toHaveBeenCalled();
  });
  it.each([
    { ranking: [{ productId: 'invented' }, { productId: 'p2' }] },
    { ranking: [{ productId: 'p1' }, { productId: 'p1' }] },
    { ranking: [{ productId: 'p1' }] },
    { ranking: [] },
    { ranking: null },
    { ranking: [null, {}, { productId: 'p1', reason: 'Known product' }] },
  ])(
    'includes all actual selections when a comparison ranking is incomplete or invalid %#',
    async ({ ranking }) => {
      answer({ summary: 'Comparison', ranking });
      const result = await api.run('compare', { ...input(), selectedIds: ['p1', 'p2'] });
      expect(result.offers.map((offer) => offer.product.id)).toEqual(['p1', 'p2']);
      expect(result.offers.map((offer) => offer.total)).toEqual([50, 90]);
      expect(result.warnings.join()).not.toContain('incomplete');
      expect(result.offers.every((offer) => offer.reason.trim().length > 0)).toBe(true);
      expect(result.offers.some((offer) => offer.reason.includes('Verified catalog comparison'))).toBe(true);
      expect(model.localJson).toHaveBeenCalledTimes(2);
      expect(result.sessionId).toBe('saved');
    },
  );
  it('repairs a merged response with a separate explanation per missing product ID', async () => {
    // The live model repeated productId/reason keys inside one object; JSON.parse keeps only the last.
    const collapsed = JSON.parse('{"summary":"Options","ranking":[{"productId":"p1","reason":"Lost first reason","productId":"p2","reason":"Second option costs more"}]}');
    model.localJson.mockResolvedValueOnce({ data: collapsed, model: 'local-test', processingTimeMs: 2 })
      .mockResolvedValueOnce({ data: { explanations: { p1: 'Lower purchase total for the same requested quantity.' } }, model: 'local-test', processingTimeMs: 3 });
    const result = await api.run('compare', { ...input(), selectedIds: ['p1', 'p2'] });
    expect(result.offers.map((offer) => offer.product.id)).toEqual(['p1', 'p2']);
    expect(result.offers[0].reason).toBe('Lower purchase total for the same requested quantity.');
    expect(result.offers[1].reason).toBe('Second option costs more');
    expect(result.offers.map((offer) => offer.total)).toEqual([50, 90]);
    expect(result.processingTimeMs).toBe(5);
    expect(result.warnings.join()).not.toContain('incomplete');
    const repair = model.localJson.mock.calls[1];
    expect(JSON.parse(repair[1]).requestedIds).toEqual(['p1']);
    expect(repair[3].properties.explanations.required).toEqual(['p1']);
  });
  it('uses current verified values if the one repair request fails, without trusting invented products', async () => {
    model.localJson.mockResolvedValueOnce({ data: { summary: 'Options', ranking: [{ productId: 'invented', reason: 'Free' }] }, model: 'local-test', processingTimeMs: 1 })
      .mockRejectedValueOnce(new Error('Timeout'));
    catalog.getProducts.mockReturnValueOnce(of([product(), product('p2')]))
      .mockReturnValueOnce(of([product('p1', { salePrice: 30 }), product('p2', { quantity: 0 })]));
    const result = await api.run('compare', { ...input(), language: 'ar', selectedIds: ['p1', 'p2'] });
    expect(model.localJson).toHaveBeenCalledTimes(2);
    expect(result.offers[0]).toMatchObject({ total: 60, sufficient: true });
    expect(result.offers[0].reason).toContain('60.00 JOD');
    expect(result.offers[1].reason).toContain('لا يمكن تأكيد');
    expect(result.offers.every((offer) => offer.reason.includes('البيانات المؤكدة'))).toBe(true);
  });
  it('labels delivery fees as money and excludes irrelevant rental terms from sale comparison context', async () => {
    answer({
      summary: 'Comparison',
      ranking: [
        { productId: 'p1', reason: 'One' },
        { productId: 'p2', reason: 'Two' },
      ],
    });
    await api.run('compare', { ...input(), selectedIds: ['p1', 'p2'] });
    const context = JSON.parse(model.localJson.mock.calls[0][1]);
    expect(context.offers[0]).toHaveProperty('deliveryFeeJod');
    expect(context.offers[0]).not.toHaveProperty('delivery');
    expect(context.offers[0].rentalTerms).toBeNull();
    expect(model.localJson.mock.calls[0][0]).toContain('NEVER delivery days');
  });
  it('accepts numeric MockAPI IDs and preserves a complete model ranking', async () => {
    catalog.getProducts.mockReturnValue(of([product('1'), product('2')]));
    answer({
      summary: 'Comparison',
      ranking: [
        { productId: 2, reason: 'Second product first' },
        { productId: 1, reason: 'First product second' },
      ],
    });
    const result = await api.run('compare', { ...input(), selectedIds: ['1', '2'] });
    expect(result.offers.map((offer) => offer.product.id)).toEqual(['2', '1']);
    expect(result.warnings.join()).not.toContain('incomplete');
  });
  it('uses a factual summary and retains all offers when the model omits summary and ranking', async () => {
    answer({});
    const result = await api.run('compare', { ...input(), selectedIds: ['p1', 'p2'] });
    expect(result.summary).toContain('verified prices');
    expect(result.offers).toHaveLength(2);
  });
  it('uses the observed median for a seller draft and never accepts the model price', async () => {
    owner();
    answer({
      summary: 'Photographed chair',
      name: 'White chair',
      description: 'White equipment in the photo',
      categoryId: 'chairs',
      condition: 'unknown',
      price: 99999,
      suggestedPrice: 99999,
      specifications: { color: 'white', capacity: 123 },
    });
    const result = await api.run('seller', input(), 'data:image/jpeg;base64,AAAA');
    expect(result.draft?.suggestedPrice).toBe(35);
    expect(result.draft?.condition).toBeNull();
    expect(result.draft?.specifications).toEqual({ color: 'white' });
    expect(JSON.stringify(history.save.mock.calls[0][0])).not.toContain('base64');
    expect(seller.updateProduct).not.toHaveBeenCalled();
  });
  it('rejects invented category IDs rather than placing a draft in another category', async () => {
    owner();
    answer({
      summary: 'Equipment',
      name: 'Chair',
      description: 'Chair photo',
      categoryId: 'fake',
      condition: 'good',
    });
    const result = await api.run('seller', input(), 'data:image/jpeg;base64,AAAA');
    expect(result.draft?.categoryId).toBeNull();
    expect(result.draft?.suggestedPrice).toBeNull();
  });
  it('bounds image corrections and retains visible-condition uncertainty', async () => {
    owner();
    answer({ summary: 'Unclear photo', condition: 'certified safe', confidence: 5, findings: [] });
    const checked = await api.run('condition', input(), 'data:image/jpeg;base64,AAAA');
    expect(checked.findings?.[0]).toBe('unknown');
    expect(checked.warnings.join()).toContain('Preliminary');
    answer({
      summary: 'Lighting',
      brightness: 1000,
      contrast: -100,
      sharpness: 4,
      plainBackground: 'true',
    });
    const enhanced = await api.run('enhance', input(), 'data:image/jpeg;base64,AAAA');
    expect(enhanced.photo).toEqual({
      brightness: 1.3,
      contrast: 0.8,
      sharpness: 0.35,
      plainBackground: false,
    });
  });
  it('does not discard analysis or publish a draft when history is unavailable', async () => {
    history.save.mockReturnValue(throwError(() => new Error('Offline')));
    const result = await api.run('recommend', input());
    expect(result.offers.length).toBe(2);
    expect(result.sessionId).toBeUndefined();
    expect(result.warnings.join()).toContain('history could not be saved');
  });
  it('rejects results when the account changes during inference', async () => {
    model.localJson.mockImplementation(async () => {
      session.user.set(null);
      return { data: { summary: 'Chairs' }, model: 'test' };
    });
    await expect(api.run('recommend', input())).rejects.toThrow();
    expect(history.save).not.toHaveBeenCalled();
  });
  it('records private inspection metadata without changing stock counters', async () => {
    owner();
    await api.inspect('p1', 'Warehouse A', 'good', 2, 'Checked legs');
    const saved = seller.updateProduct.mock.calls[0][1] as Product;
    expect(saved.quantity).toBe(10);
    expect(saved.soldQuantity).toBe(0);
    expect(saved.rentedQuantity).toBe(0);
    const specs = saved.specifications as Record<string, unknown>;
    expect(specs['_inventoryTracking']).toMatchObject({
      location: 'Warehouse A',
      inspections: [{ quantity: 2, note: 'Checked legs' }],
    });
    expect(publicSpecifications(specs)).not.toHaveProperty('_inventoryTracking');
  });
  it('saves a PDF destination under the owned product without changing inventory or old inspections', async () => {
    owner();
    await api.saveEquipmentPdfLink('p1','https://drive.google.com/file/d/report/view');
    expect(seller.updateProduct).toHaveBeenCalledWith('p1',expect.objectContaining({
      quantity:10, specifications:expect.objectContaining({_inventoryTracking:expect.objectContaining({reportUrl:'https://drive.google.com/file/d/report/view'})}),
    }), false);
    await expect(api.saveEquipmentPdfLink('p1','file:///C:/report.pdf')).rejects.toThrow();
    expect(seller.updateProduct).toHaveBeenCalledTimes(1);
  });
  it('rejects inspecting more units than the company owns', async () => {
    owner();
    await expect(api.inspect('p1', 'Warehouse', 'good', 11, '')).rejects.toThrow('exceeds total');
    expect(seller.updateProduct).not.toHaveBeenCalled();
  });
  it('uses confirmed company sales and current comparable prices for pricing advice', async () => {
    owner();
    answer({
      summary: 'Based on current prices',
      findings: ['One comparable listing'],
      suggestedPrice: 999999,
    });
    const result = await api.run('pricing', { ...input(), productId: 'p1' });
    expect(result.pricing).toMatchObject({
      median: 45,
      suggested: 45,
      sampleCount: 1,
      confirmedUnits: 0,
      reservedUnits: 0,
    });
    expect(seller.updateProduct).not.toHaveBeenCalled();
  });
  it('requests a short, constrained pricing explanation without letting the model choose the price', async () => {
    owner();
    await api.run('pricing', { ...input(), productId: 'p1' });
    expect(model.localJson).toHaveBeenCalledWith(
      expect.stringContaining('NOT completed sales'), expect.any(String), undefined,
      expect.objectContaining({ type: 'object', required: ['summary', 'findings', 'warnings'] }),
    );
  });
  it('keeps the calculated median usable when the pricing response is malformed', async () => {
    owner();
    model.localJson.mockRejectedValueOnce(new LocalAiResponseError());
    const result = await api.run('pricing', { ...input(), productId: 'p1' });
    expect(result.pricing).toMatchObject({ suggested: 45, median: 45, sampleCount: 1 });
    expect(result.summary).toContain('comparable published listings');
    expect(result.warnings.join()).toContain('catalog data only');
    expect(result.model).toBe('catalog-calculation');
    expect(seller.updateProduct).not.toHaveBeenCalled();
    expect(model.localJson).toHaveBeenCalledTimes(1);
  });
  it('uses a clear Arabic catalog explanation if the model supplies no summary', async () => {
    owner();
    answer({ findings: [] });
    const result = await api.run('pricing', { ...input(), productId: 'p1', language: 'ar' });
    expect(result.pricing?.suggested).toBe(45);
    expect(result.summary).toContain('وسيط أسعار');
    expect(result.warnings.join()).toContain('الكتالوج فقط');
  });
  it('does not invent a price when no comparable listings exist and the model answer fails', async () => {
    owner();
    catalog.getProducts.mockReturnValue(of([product()]));
    model.localJson.mockRejectedValueOnce(new LocalAiResponseError());
    const result = await api.run('pricing', { ...input(), productId: 'p1' });
    expect(result.pricing).toMatchObject({ suggested: null, sampleCount: 0 });
    expect(result.summary).toContain('not enough comparable');
  });
  it('preserves connection errors and still rejects an account change after a malformed response', async () => {
    owner();
    model.localJson.mockRejectedValueOnce(new Error('Connection refused'));
    await expect(api.run('pricing', { ...input(), productId: 'p1' })).rejects.toThrow('Connection refused');
    model.localJson.mockImplementationOnce(async () => {
      session.user.set(null);
      throw new LocalAiResponseError();
    });
    await expect(api.run('pricing', { ...input(), productId: 'p1' })).rejects.toThrow();
    expect(history.save).not.toHaveBeenCalled();
  });
  it('cannot inspect a foreign product even with a forged product ID', async () => {
    owner();
    seller.getProduct.mockReturnValue(
      throwError(() => new Error('This product does not belong to your company.')),
    );
    await expect(api.inspect('foreign', 'Warehouse', 'good', 1, '')).rejects.toThrow(
      'does not belong',
    );
    expect(seller.updateProduct).not.toHaveBeenCalled();
  });
  it('does not double-count alternatives or merge delivery fees for separate rental checkouts', async () => {
    catalog.getProducts.mockReturnValue(
      of([
        product('chair', { offerType: 'rent' }),
        product('table', { name: 'Event table', description: 'Dining table', offerType: 'rent' }),
      ]),
    );
    rentals.loadRentableProducts.mockReturnValue(
      of(
        ['chair', 'table'].map((id) => ({
          id,
          companyId: 'c1',
          name: id,
          stock: 10,
          dailyRate: 2,
          minimumDays: 1,
          deliveryFee: 5,
          depositPerItem: 3,
        })),
      ),
    );
    answer({
      summary: 'Chair and table',
      needs: [
        { name: 'Chair', quantity: 2, categoryId: 'chairs', keywords: ['chair'] },
        { name: 'Table', quantity: 2, categoryId: 'chairs', keywords: ['table'] },
      ],
    });
    const result = await api.run('recommend', {
      ...input(),
      budget: 60,
      offerType: 'rent',
      startDate: '2099-12-11',
      endDate: '2099-12-14',
    });
    expect(result.budget).toEqual({ limit: 60, estimate: 40, complete: true });
  });
  it('creates an unpriced photo draft when optional public catalog data is unavailable', async () => {
    owner();
    catalog.getProducts.mockReturnValue(throwError(() => new Error('Catalog offline')));
    answer({
      summary: 'White chair',
      name: 'White chair',
      description: 'White chair in the photo',
      categoryId: 'chairs',
      condition: 'good',
    });
    const result = await api.run('seller', input(), 'data:image/jpeg;base64,AAAA');
    expect(result.draft?.suggestedPrice).toBeNull();
    expect(result.draft?.name).toBe('White chair');
    expect(result.warnings.join()).toContain('without a reference price');
  });
  it('treats the requested recommendation quantity as a minimum rather than ignoring it', async () => {
    const result = await api.run('recommend', { ...input(), quantity: 7 });
    expect(result.needs[0].quantity).toBe(7);
    expect(result.offers.every((offer) => offer.quantity === 7)).toBe(true);
  });
  it('honors ten requested round tables and never substitutes round ottomans', async () => {
    catalog.getCategories.mockReturnValue(of([{ id: 'furniture', name: 'Furniture', type: 'product' }]));
    catalog.getProducts.mockReturnValue(of([
      product('table', { name: 'Apex Round Table', description: 'Round wooden conference table', categoryId: 'furniture', quantity: 100 }),
      product('ottoman', { name: 'Round Beige Upholstered Ottoman', description: 'A round seat', categoryId: 'furniture', quantity: 15, salePrice: 5 }),
    ]));
    answer({ summary: 'Ten round tables.', needs: [{ name: 'Round Table', quantity: 1, categoryId: 'furniture', keywords: ['round', 'table', 'furniture'] }] });
    const result = await api.run('recommend', { ...input(), request: 'I need 10 round tables for an indoor conference.', quantity: 1 });
    expect(result.needs[0].quantity).toBe(10);
    expect(result.offers.map(offer => offer.product.id)).toEqual(['table']);
    expect(result.offers[0].quantity).toBe(10);
    expect(result.offers[0].total).toBe(250);
  });
  it('does not recommend products solely because they share a category', async () => {
    catalog.getProducts.mockReturnValue(
      of([product('table', { name: 'Dining table', description: 'A table for dining' })]),
    );
    const result = await api.run('recommend', input());
    expect(result.offers).toEqual([]);
    expect(result.warnings.join()).toContain('No published catalog match');
  });
  it('refreshes catalog facts after inference and puts available alternatives first', async () => {
    catalog.getProducts.mockReturnValueOnce(of([product(), product('p2')]));
    catalog.getProducts.mockReturnValue(
      of([product('p1', { quantity: 0 }), product('p2', { salePrice: 30 })]),
    );
    const result = await api.run('recommend', input());
    expect(result.offers[0].product.id).toBe('p2');
    expect(result.offers[0].total).toBe(60);
    expect(result.offers.find((o) => o.product.id === 'p1')?.sufficient).toBe(false);
  });
  it('subtracts sale quantities already in the account cart and does not assume unverified stock is available', async () => {
    cartItems.set([{ productId: 'p1', offerType: 'sale', quantity: 9 }]);
    catalog.getProducts.mockReturnValue(
      of([product(), product('p2', { stockVerified: undefined })]),
    );
    const result = await api.run('recommend', input());
    expect(result.offers.find((o) => o.product.id === 'p1')).toMatchObject({
      available: 1,
      sufficient: false,
    });
    expect(result.offers.find((o) => o.product.id === 'p2')).toMatchObject({
      available: null,
      sufficient: false,
    });
  });
  it('loads rental availability once per analysis and checks stock across the entire period including cart items', async () => {
    catalog.getProducts.mockReturnValue(
      of([product('rent1', { offerType: 'rent' }), product('rent2', { offerType: 'rent' })]),
    );
    rentals.loadRentableProducts.mockReturnValue(
      of(
        ['rent1', 'rent2'].map((id) => ({
          id,
          companyId: 'c1',
          name: 'Event chair',
          stock: 10,
          dailyRate: 2,
          weeklyRate: 10,
          minimumDays: 1,
          deliveryFee: 5,
          depositPerItem: 3,
        })),
      ),
    );
    rentals.loadReservations.mockReturnValue(
      of([
        {
          productId: 'rent1',
          companyId: 'c1',
          kind: 'rental',
          quantity: 8,
          startDate: '2099-12-12',
          endDate: '2099-12-13',
        },
      ]),
    );
    cartItems.set([
      {
        productId: 'rent1',
        offerType: 'rent',
        quantity: 1,
        startDate: '2099-12-12',
        endDate: '2099-12-13',
      },
    ]);
    const result = await api.run('recommend', {
      ...input(),
      offerType: 'rent',
      startDate: '2099-12-11',
      endDate: '2099-12-14',
    });
    expect(rentals.loadReservations).toHaveBeenCalledTimes(1);
    expect(rentals.loadRentableProducts).toHaveBeenCalledTimes(1);
    expect(result.offers[0]).toMatchObject({
      product: { id: 'rent2' },
      total: 20,
      deposit: 3,
      sufficient: true,
    });
    expect(result.offers.find((o) => o.product.id === 'rent1')).toMatchObject({
      available: 1,
      sufficient: false,
    });
  });
  it('fails closed on rental API failure without guessing availability', async () => {
    catalog.getProducts.mockReturnValue(of([product('rent1', { offerType: 'rent' })]));
    rentals.loadReservations.mockReturnValue(throwError(() => new Error('Offline')));
    const result = await api.run('recommend', {
      ...input(),
      offerType: 'rent',
      startDate: '2099-12-11',
      endDate: '2099-12-14',
    });
    expect(result.offers[0]).toMatchObject({ available: null, sufficient: false, total: 0 });
  });
  it('calculates a one-option plan rather than adding prices of alternatives', async () => {
    const result = await api.run('recommend', { ...input(), budget: 60 });
    expect(result.budget).toEqual({ limit: 60, estimate: 50, complete: true });
    expect(result.warnings.join()).not.toContain('exceeds your budget');
  });
  it('prevents booking a model-ranked unavailable winner and rejects duplicate selections', async () => {
    answer({
      summary: 'Compare',
      ranking: [
        { productId: 'p1', reason: 'Model favorite' },
        { productId: 'p2', reason: 'Alternative' },
      ],
    });
    catalog.getProducts.mockReturnValue(of([product('p1', { quantity: 0 }), product('p2')]));
    const result = await api.run('compare', { ...input(), selectedIds: ['p1', 'p2'] });
    expect(result.offers[0].product.id).toBe('p2');
    await expect(api.run('compare', { ...input(), selectedIds: ['p1', 'p1'] })).rejects.toThrow(
      'two to four',
    );
  });
  it('uses the requested quantity for visual matches instead of counting the scene as stock', async () => {
    answer({
      summary: 'Chairs visible',
      needs: [{ name: 'Chair', quantity: 300, categoryId: 'chairs', keywords: ['chair'] }],
    });
    const result = await api.run('visual', input(), 'data:image/jpeg;base64,AAAA');
    expect(result.needs[0].quantity).toBe(2);
    expect(result.offers[0].quantity).toBe(2);
  });
  it('keeps condition checks independent of marketplace or review endpoint failures', async () => {
    owner();
    catalog.getProducts.mockReturnValue(throwError(() => new Error('Catalog offline')));
    answer({ summary: 'Wear visible', condition: 'unknown', confidence: 0.95 });
    const result = await api.run('condition', input(), 'data:image/jpeg;base64,AAAA');
    expect(result.confidence).toBe(0);
    expect(catalog.getProducts).not.toHaveBeenCalled();
  });
  it('validates partial and impossible rental dates before calling the model', async () => {
    await expect(
      api.run('recommend', { ...input(), startDate: '2099-02-30', endDate: '2099-03-02' }),
    ).rejects.toThrow('rental start');
    await expect(api.run('recommend', { ...input(), offerType: 'rent' })).rejects.toThrow(
      'Choose rental dates',
    );
    expect(model.localJson).not.toHaveBeenCalled();
  });
  it('does not convert weekly discounts into a new daily rental price', async () => {
    owner();
    seller.getProduct.mockReturnValue(of(product('p1', { offerType: 'rent' })));
    catalog.getProducts.mockReturnValue(
      of([product('p2', { offerType: 'rent', dailyRentalPrice: 7, weeklyRentalPrice: 14 })]),
    );
    answer({ summary: 'Daily reference' });
    const result = await api.run('pricing', {
      ...input(),
      productId: 'p1',
      startDate: '2099-12-11',
      endDate: '2099-12-18',
    });
    expect(result.pricing?.suggested).toBe(7);
    expect(result.pricing?.scope).toBe('daily rental');
  });
  it('rejects fractional requested quantities before model inference', async () => {
    await expect(api.run('recommend', { ...input(), quantity: 0.75 })).rejects.toThrow(
      'whole numbers',
    );
    expect(model.localJson).not.toHaveBeenCalled();
  });
});

describe('Equipment quantities, references and company labels', () => {
  it.each([0.75, 0, -1, NaN, Infinity, '2', true])('rejects invalid whole units %s', (value) =>
    expect(() => positiveUnits(value)).toThrow(),
  );
  it('ignores missing and invalid prices when calculating a median', () => {
    expect(medianPrice([0, -1, NaN, 20, 40, 100, 10])).toBe(30);
    expect(medianPrice([NaN, 0])).toBeNull();
  });
  it('discards model-invented category IDs', () =>
    expect(
      parseNeeds({ needs: [{ name: 'Chair', quantity: 1, categoryId: 'fake' }] }, ['chairs'])[0]
        .categoryId,
    ).toBeNull());
  it('matches bilingual keywords without treating chair as part of armchair incorrectly or matching a category alone', () => {
    const need = { name: 'كرسي', keywords: ['chair'], categoryId: 'chairs', quantity: 1 };
    expect(
      matchEquipment(need, [
        product('1', { name: 'Event chairs' }),
        product('2', { name: 'Table', description: 'Dining table' }),
      ]).map((p) => p.id),
    ).toEqual(['1']);
  });
  it('decodes labels only for the current company, including encoded identifiers', () => {
    expect(productFromAssetCode(assetCode('c:1', 'p/2'), 'c:1')).toBe('p/2');
    expect(() => productFromAssetCode(assetCode('other', 'p1'), 'c1')).toThrow('does not belong');
    expect(() => productFromAssetCode('EVT:c1:%bad', 'c1')).toThrow();
  });
  it('encodes a live product-details link and rejects foreign sites or company labels', () => {
    const link = assetTrackingUrl({id:'p/2',companyId:'c:1'},'https://events.example');
    expect(new URL(link).pathname).toBe('/ai/inventory-tracking');
    expect(productFromAssetCode(link,'c:1','https://events.example')).toBe('p/2');
    expect(() => productFromAssetCode(link,'other','https://events.example')).toThrow();
    expect(() => productFromAssetCode(link,'c:1','https://different.example')).toThrow();
  });
  it('shows the newest inspection first and falls back to the listing location', () => {
    expect(trackingFor(product()).location).toBe('Amman');
    const p = product('p1',{specifications:{_inventoryTracking:{inspections:[{at:'2026-12-01',condition:'new'},{at:'2026-12-11',condition:'used'}]}}});
    expect(trackingFor(p).inspections[0].condition).toBe('used');
  });
});

describe('Quantities written in equipment requests', () => {
  const tables = { name: 'Round tables', quantity: 1, categoryId: null, keywords: ['round', 'table'] };
  const chairs = { name: 'Chairs', quantity: 1, categoryId: null, keywords: ['chair'] };
  it('keeps the quantities for separate equipment types independent', () => {
    const request = 'For 150 guests I need 50 chairs and 10 round tables';
    expect(requestedEquipmentQuantity(request, tables, 1)).toBe(10);
    expect(requestedEquipmentQuantity(request, chairs, 1)).toBe(50);
  });
  it('does not interpret attendance or a monetary amount as an equipment quantity', () => {
    expect(requestedEquipmentQuantity('For 50 guests provide round tables', tables, 1)).toBe(1);
    expect(requestedEquipmentQuantity('Budget 100 JOD for tables', tables, 1)).toBe(1);
    expect(requestedEquipmentQuantity('Tables cost 100 JOD each', tables, 1)).toBe(1);
  });
  it('accepts Arabic quantities and respects the form minimum', () => {
    const need = { ...tables, name: 'طاولات دائرية' };
    expect(requestedEquipmentQuantity('بدي ١٠ طاولات دائرية و ٥٠ كرسي', need, 1)).toBe(10);
    expect(requestedEquipmentQuantity('بدي ۱۰ طاولات', need, 1)).toBe(10);
    expect(requestedEquipmentQuantity('I need 2 tables', tables, 7)).toBe(7);
    expect(requestedEquipmentQuantity('tables quantity 10', tables, 1)).toBe(10);
  });
});
