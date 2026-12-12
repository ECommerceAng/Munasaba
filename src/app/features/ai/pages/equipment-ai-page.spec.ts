import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { accountSession } from '@core/auth/account-access.testing';
import { AuthService } from '@core/auth/auth.service';
import { AiModule } from '../ai-module';
import { EquipmentAiPage } from './equipment-ai-page';
import { EquipmentAiService } from '../data-access/equipment-ai.service';
import { EquipmentPdfStorageService } from '../data-access/equipment-pdf-storage.service';
import { ProductService } from '../../marketplace/data-access/product.service';
import { SellerProductService } from '../../seller/data-access/seller-product.service';
import { EventsService } from '../../events/data-access/events.service';
import { CartService } from '../../shop/data-access/cart.service';
import { Product } from '../../marketplace/data-access/marketplace.models';
import { EquipmentAiResult } from '../data-access/equipment-ai.models';
import { environment } from '../../../../environments/environment';

const product = {
  id: '1',
  name: 'Chair',
  offerType: 'sale',
  stockVerified: true,
  quantity: 5,
  companyId: 'c1',
  company: 'My company',
  status: 'active',
  totalQuantity: 5,
  soldQuantity: 0,
  condition: 'good',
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
    qr: ReturnType<typeof vi.fn>;
    assetRentals: ReturnType<typeof vi.fn>;
    assetReservations: ReturnType<typeof vi.fn>;
    recordAssetRental: ReturnType<typeof vi.fn>;
    saveEquipmentPdfLink: ReturnType<typeof vi.fn>;
  };
  let catalog: { getProducts: ReturnType<typeof vi.fn>; getProduct: ReturnType<typeof vi.fn> };
  let cart: { items: ReturnType<typeof vi.fn>; add: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    session = accountSession('customer', '25');
    api = {
      run: vi.fn(async () => analysis()),
      models: vi.fn(() =>
        of({
          models: [
            { name: environment.equipmentAi.model },
            { name: environment.equipmentAi.visionModel },
          ],
        }),
      ),
      saveResult: vi.fn(async () => {}),
      history: { mine: vi.fn(() => of([])) },
      qr: vi.fn(async () => 'data:image/png;base64,label'),
      assetRentals: vi.fn(async () => []),
      assetReservations: vi.fn(async () => []),
      recordAssetRental: vi.fn(async () => ({})),
      saveEquipmentPdfLink: vi.fn(async () => product),
    };
    catalog = { getProducts: vi.fn(() => of([product])), getProduct: vi.fn(() => of(product)) };
    cart = { items: vi.fn(() => []), add: vi.fn(async () => {}) };
    TestBed.configureTestingModule({
      imports: [AiModule],
      providers: [
        { provide: AuthService, useValue: session.auth },
        { provide: EquipmentAiService, useValue: api },
        {
          provide: EquipmentPdfStorageService,
          useValue: { publish: vi.fn(async () => 'https://files.example.test/equipment.pdf') },
        },
        { provide: ProductService, useValue: catalog },
        {
          provide: SellerProductService,
          useValue: {
            getProducts: () => of([product]),
            ownedCompany: async () => ({ id: 'c1' }),
            pdfWarning: () => '',
            refreshEquipmentPdf: vi.fn(async () => {}),
          },
        },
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
  it.each([
    ['seller-assistant', 'seller'], ['photo-enhancer', 'enhance'],
    ['condition-check', 'condition'], ['pricing-advisor', 'pricing'],
  ] as const)('opens %s directly for the equipment company', async (path, mode) => {
    session.user.update(user => ({ ...user!, role: 'equipmentOwner' }));
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl(`/${path}?productId=1`, EquipmentAiPage);
    await vi.waitFor(() => expect(component.loading()).toBe(false));
    expect(component.mode).toBe(mode);
    expect(component.input.productId).toBe('1');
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
  it('shows request facts and keeps long analysis and notes collapsed until requested', async () => {
    const { fixture, page: p } = await page();
    const result = analysis();
    result.summary = 'A detailed recommendation with verified catalog options. '.repeat(8);
    result.warnings = ['Confirm the dimensions with the supplier.', 'Confirm the dimensions with the supplier.'];
    p.result.set(result);
    p.analysisInput.set({ ...p.input, guests: 50, quantity: 10 });
    fixture.detectChanges();
    const panel = fixture.nativeElement.querySelector('.analysis-summary') as HTMLElement;
    expect(panel.querySelector('h2')?.textContent).toContain('Your equipment plan');
    expect(panel.querySelector('.analysis-facts')?.textContent).toContain('50');
    expect(panel.querySelector('.analysis-facts')?.textContent).toContain('10');
    expect(panel.querySelector('.analysis-lead')!.textContent!.length).toBeLessThan(285);
    const notes = panel.querySelector('details') as HTMLDetailsElement;
    expect(notes.open).toBe(false);
    expect(notes.querySelectorAll('li')).toHaveLength(1);
    notes.querySelector('summary')!.click();
    expect(notes.open).toBe(true);
    expect(notes.querySelector('.analysis-full')?.textContent).toBe(result.summary);
  });
  it('summarizes verified comparison availability and keeps the full explanation optional', async () => {
    TestBed.inject(ActivatedRoute).snapshot.data['mode'] = 'compare';
    const { fixture, page: p } = await page();
    const answer = analysis();
    answer.sessionId = 'saved';
    answer.summary = 'ID 1 has available stock.';
    answer.warnings = ['ID 2 has zero available quantity.'];
    answer.offers.unshift({ ...answer.offers[0], product: { ...product, id: '2', name: 'Out-of-stock table' }, sufficient: false, available: 0 });
    p.result.set(answer);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect([...root.querySelectorAll('.comparison-stats strong')].map((e) => e.textContent)).toEqual(['2', '1', '1']);
    expect(root.querySelector('.comparison-next h3')?.textContent).toBe('Chair');
    expect(root.querySelector('.comparison-unavailable')?.textContent).toContain('Out-of-stock table');
    const explanation = root.querySelector('details.comparison-explanation')!;
    expect(explanation.hasAttribute('open')).toBe(false);
    expect(explanation.textContent).toContain('Chair has available stock.');
    expect(explanation.textContent).toContain('Out-of-stock table has zero available quantity.');
    expect(explanation.textContent).not.toContain('ID 2');
  });
  it('does not highlight unavailable or over-budget offers as ready to choose', async () => {
    TestBed.inject(ActivatedRoute).snapshot.data['mode'] = 'compare';
    const { fixture, page: p } = await page();
    const answer = analysis();
    answer.offers[0].withinBudget = false;
    p.result.set(answer);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.comparison-next')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('No offer meets all availability and budget checks.');
    answer.offers[0] = { ...answer.offers[0], sufficient: false, withinBudget: true };
    p.result.set({ ...answer });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.comparison-next')).toBeNull();
    expect(p.comparisonOverview().available).toBe(0);
  });
  it.each(['enhance', 'pricing', 'condition'])(
    'shows only relevant inputs for %s',
    async (mode) => {
      session.user.update((user) => ({ ...user!, role: 'equipmentOwner' }));
      TestBed.inject(ActivatedRoute).snapshot.data['mode'] = mode;
      const { fixture } = await page();
      const element = fixture.nativeElement as HTMLElement;
      expect(element.querySelector('textarea[name="request"]')).toBeNull();
      expect(element.querySelector('input[name="guests"]')).toBeNull();
      expect(element.querySelector('input[name="budget"]')).toBeNull();
      expect(!!element.querySelector('select[name="productId"]')).toBe(mode !== 'enhance');
      expect(!!element.querySelector('input[type="file"]')).toBe(mode !== 'pricing');
    },
  );
  it('changes the output background without making an unnecessary AI request and uses a PNG download', async () => {
    session.user.update((user) => ({ ...user!, role: 'equipmentOwner' }));
    TestBed.inject(ActivatedRoute).snapshot.data['mode'] = 'enhance';
    const { fixture, page: p } = await page();
    p.image.set('data:image/png;base64,source');
    await p.changeBackground('transparent');
    expect(api.run).not.toHaveBeenCalled();
    expect(p.background()).toBe('transparent');
    p.result.set({
      summary: 'Photo',
      warnings: [],
      offers: [],
      needs: [],
      photo: { brightness: 1, contrast: 1, sharpness: 0, plainBackground: true },
    });
    p.enhanced.set('data:image/png;base64,export');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a[download]').getAttribute('download')).toBe(
      'equipment-enhanced.png',
    );
    expect(fixture.nativeElement.textContent).toContain('Transparent background (PNG)');
  });
  it('keeps tracking separate from AI tools and explains selection, label download and scanning', async () => {
    session.user.update((user) => ({ ...user!, role: 'equipmentOwner' }));
    TestBed.inject(ActivatedRoute).snapshot.data['mode'] = 'tracking';
    const { fixture } = await page();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.feature-nav')).toBeNull();
    expect(root.querySelectorAll('.tracking-guide li')).toHaveLength(4);
    expect(root.querySelector('label[for="tracking-product"]')?.textContent).toContain(
      'company products',
    );
    expect(root.querySelector('details.existing-label')?.hasAttribute('open')).toBe(false);
    const liveLink = Array.from(root.querySelectorAll('a')).find((link) =>
      link.textContent?.includes('Open live equipment details'),
    );
    expect(liveLink?.closest('details.existing-label')).not.toBeNull();
    expect(root.textContent).toContain('Workspace pages → Equipment tracking');
    expect(root.querySelector('app-equipment-qr-label')).not.toBeNull();
    expect(root.querySelector('input[type="url"]')).toBeNull();
    expect(root.textContent).not.toContain('upload it to Drive');
    expect(root.textContent).toContain('Scan to download the PDF');
    expect(api.models).not.toHaveBeenCalled();
    expect(api.history.mine).not.toHaveBeenCalled();
  });
  it('keeps the Sakura card before a PDF is hosted and links the uploaded PDF automatically', async () => {
    session.user.update((user) => ({ ...user!, role: 'equipmentOwner' }));
    TestBed.inject(ActivatedRoute).snapshot.data['mode'] = 'tracking';
    api.qr.mockResolvedValue('');
    const { fixture, page: p } = await page();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.sakura-tree')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Prepare PDF QR');
    vi.spyOn(p, 'preparePdf').mockResolvedValue('data:application/pdf;base64,JVBERi0=');
    await p.generatePdfQr();
    expect(TestBed.inject(EquipmentPdfStorageService).publish).toHaveBeenCalledWith(
      '1',
      'data:application/pdf;base64,JVBERi0=',
    );
    expect(api.saveEquipmentPdfLink).toHaveBeenCalledWith(
      '1',
      'https://files.example.test/equipment.pdf',
    );
    expect(p.notice()).toContain('phone camera');
  });
  it('reveals the supplied QR from the tree and restores the hint without regenerating it', async () => {
    session.user.update((user) => ({ ...user!, role: 'equipmentOwner' }));
    TestBed.inject(ActivatedRoute).snapshot.data['mode'] = 'tracking';
    const { fixture, page: p } = await page();
    p.qr.set('data:image/png;base64,label');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const tree = root.querySelector<HTMLButtonElement>('.sakura-scene')!;
    const generate = vi.spyOn(p, 'generatePdfQr');
    expect(tree.querySelector('.sakura-tree')?.getAttribute('src')).toBe('equipment-tracking-blossom.webp');
    expect(tree.querySelector('.scene-hint')?.textContent).toContain('Tap the tree to see QR code');
    tree.click();
    fixture.detectChanges();
    expect(tree.getAttribute('aria-pressed')).toBe('true');
    expect(tree.querySelector('.sakura-qr')?.getAttribute('src')).toBe('data:image/png;base64,label');
    tree.click();
    fixture.detectChanges();
    expect(tree.getAttribute('aria-pressed')).toBe('false');
    expect(tree.querySelector('.scene-hint')?.textContent).toContain('Tap the tree to see QR code');
    expect(generate).not.toHaveBeenCalled();
  });
  it('does not generate a QR or claim success when file hosting fails', async () => {
    session.user.update((user) => ({ ...user!, role: 'equipmentOwner' }));
    TestBed.inject(ActivatedRoute).snapshot.data['mode'] = 'tracking';
    const { page: p } = await page();
    vi.spyOn(p, 'preparePdf').mockResolvedValue('data:application/pdf;base64,JVBERi0=');
    vi.mocked(TestBed.inject(EquipmentPdfStorageService).publish).mockRejectedValue(
      new Error('File hosting unavailable'),
    );
    await p.generatePdfQr();
    expect(api.saveEquipmentPdfLink).not.toHaveBeenCalled();
    expect(p.error()).toBe('File hosting unavailable');
    expect(p.notice()).not.toContain('phone camera');
  });
  it('calculates day-specific rental availability including blocks and overdue delivered equipment', async () => {
    session.user.update((user) => ({ ...user!, role: 'equipmentOwner' }));
    TestBed.inject(ActivatedRoute).snapshot.data['mode'] = 'tracking';
    const { page: p } = await page();
    p.products.set([{ ...product, offerType: 'rent', totalQuantity: 10, quantity: 8 }]);
    const tomorrow = new Date(Date.parse(p.today) + 86400000).toISOString().slice(0, 10);
    p.assetRentals.set([
      {
        id: 'r1',
        companyId: 'c1',
        rentalStatus: 'delivered',
        startDate: '2020-01-01',
        endDate: '2020-01-02',
        items: [{ productId: '1', quantity: 2 }],
      } as any,
    ]);
    p.assetReservations.set([
      {
        companyId: 'c1',
        productId: '1',
        startDate: p.today,
        endDate: tomorrow,
        kind: 'block',
        quantity: 3,
      },
    ]);
    expect(p.assetDays()[0]).toMatchObject({ available: 5, booked: 2, blocked: 3 });
    p.assetAvailabilityError.set(true);
    expect(p.assetDays()).toEqual([]);
  });
  it('requires a physical confirmation and refreshes tracking after a recorded handover', async () => {
    session.user.update((user) => ({ ...user!, role: 'equipmentOwner' }));
    TestBed.inject(ActivatedRoute).snapshot.data['mode'] = 'tracking';
    const { page: p } = await page();
    const rental = { id: 'r1', rentalStatus: 'approved' } as any;
    p.setRentalEdit('r1', 'condition', 'good');
    await p.recordRental(rental);
    expect(api.recordAssetRental).not.toHaveBeenCalled();
    p.setRentalEdit('r1', 'confirmed', true);
    await p.recordRental(rental);
    expect(api.recordAssetRental).toHaveBeenCalledWith('1', 'r1', {
      status: 'delivered',
      condition: 'good',
      notes: '',
    });
    expect(p.notice()).toContain('refreshed');
  });
  it('clears irrelevant rental dates when choosing sale equipment', async () => {
    const { page: p } = await page();
    p.input.startDate = '2099-12-11';
    p.input.endDate = '2099-12-14';
    p.input.offerType = 'sale';
    p.offerTypeChanged();
    expect(p.input.startDate).toBe('');
    expect(p.input.endDate).toBe('');
    expect(p.hasRentalSelection).toBe(false);
  });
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
