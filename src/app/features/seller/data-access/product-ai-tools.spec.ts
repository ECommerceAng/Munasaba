import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { AiSessionsApiService } from '@core/api/ai-sessions-api.service';
import { SellerProductService } from './seller-product.service';
import { ProductService } from '../../marketplace/data-access/product.service';
import { SellerModule } from '../seller-module';
import { AuthService } from '@core/auth/auth.service';
import { accountSession } from '@core/auth/account-access.testing';
import { EquipmentAiService } from '../../ai/data-access/equipment-ai.service';
import { EquipmentAiResult } from '../../ai/data-access/equipment-ai.models';
import { Product } from '../../marketplace/data-access/marketplace.models';
import { ProductAiTools } from '../components/product-ai-tools';
import { ManageProductsComponent } from '../pages/manage-products/manage-products';

const product = (): Product => ({
  name: 'Chair',
  categoryId: 'chairs',
  description: 'Original',
  offerType: 'sale',
  quantity: 10,
  salePrice: 10,
  dailyRentalPrice: 0,
  weeklyRentalPrice: 0,
  condition: 'good',
  companyId: 'c1',
  company: 'Mine',
  category: 'Chairs',
  location: 'Amman',
  imageUrl: '',
  rating: 0,
});
const result = (): EquipmentAiResult => ({
  summary: 'Analysis',
  warnings: [],
  needs: [],
  offers: [],
});
describe('Four product AI cards share one editable product form', () => {
  let session: ReturnType<typeof accountSession>;
  let api: { run: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    session = accountSession('equipmentOwner');
    api = {
      run: vi.fn(async (mode) => ({
        ...result(),
        ...(mode === 'seller'
          ? {
              draft: {
                name: 'White chair',
                description: 'White event chair',
                categoryId: 'chairs',
                keywords: ['chair'],
                specifications: { color: 'white' },
                condition: 'worn',
                suggestedPrice: 999,
                offerType: 'rent',
              },
            }
          : {}),
        ...(mode === 'condition' ? { findings: ['used', 'Visible scratch'], confidence: 0.9 } : {}),
        ...(mode === 'pricing' ? { pricing: { suggested: 25, sampleCount: 2 } } : {}),
        ...(mode === 'enhance'
          ? { photo: { brightness: 1, contrast: 1, sharpness: 0, plainBackground: true } }
          : {}),
      })),
    };
    TestBed.configureTestingModule({
      imports: [SellerModule],
      providers: [
        { provide: EquipmentAiService, useValue: api },
        { provide: AuthService, useValue: session.auth },
      ],
    });
  });
  function page() {
    const fixture = TestBed.createComponent(ProductAiTools);
    fixture.componentRef.setInput('product', product());
    fixture.componentRef.setInput('photo', 'data:image/webp;base64,original');
    fixture.detectChanges();
    const tools = fixture.componentInstance;
    const enhancedPhoto = vi
      .spyOn(
        tools as unknown as {
          enhancedPhoto: (...args: unknown[]) => Promise<string>;
        },
        'enhancedPhoto',
      )
      .mockResolvedValue('data:image/webp;base64,enhanced');
    return { fixture, tools, enhancedPhoto };
  }
  it('renders four cards without introducing a second product form', () => {
    const { fixture } = page();
    expect(fixture.nativeElement.querySelectorAll('.ai-card')).toHaveLength(4);
    expect(fixture.nativeElement.querySelectorAll('form')).toHaveLength(0);
  });
  it('combines all four tools without losing the other suggestions, stock or offer type', async () => {
    const { fixture, tools } = page();
    const parent = Object.assign(Object.create(ManageProductsComponent.prototype), {
      form: tools.product,
      saving: () => false,
      photosBusy: () => false,
      categories: () => [{ id: 'chairs', name: 'Chairs' }],
      photos: { update: vi.fn() },
      photoError: { set: vi.fn() },
      specificationsText: '',
    }) as ManageProductsComponent;
    tools.applyChange.subscribe((change) => parent.applyAiChange(change));
    await tools.run('seller');
    expect(parent.form.name).toBe('Chair');
    expect(parent.form.description).toBe('Original');
    tools.apply('seller');
    expect(parent.form).toMatchObject({
      name: 'White chair',
      salePrice: 10,
      condition: 'good',
      quantity: 10,
      offerType: 'sale',
    });
    await tools.run('condition');
    tools.apply('condition');
    await tools.run('pricing');
    tools.apply('pricing');
    await tools.run('enhance');
    tools.apply('enhance');
    expect(parent.form).toMatchObject({
      name: 'White chair',
      description: 'White event chair',
      salePrice: 25,
      condition: 'used',
      quantity: 10,
      offerType: 'sale',
      imageUrl: 'data:image/webp;base64,enhanced',
    });
    expect(parent.specificationsText).toContain('color: white');
    expect(api.run).toHaveBeenCalledWith(
      'pricing',
      expect.objectContaining({ productId: '' }),
      undefined,
      expect.objectContaining({ name: 'White chair', condition: 'used' }),
    );
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Applied to this form.');
  });
  it('discards results from an older photo or another account', async () => {
    const { tools } = page();
    let finish!: (value: EquipmentAiResult) => void;
    api.run.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = tools.run('seller');
    tools.photo = 'data:image/png;base64,new';
    finish(result());
    await pending;
    expect(tools.answer('seller')).toBeUndefined();
    await tools.run('condition');
    session.user.update((user) => ({ ...user!, id: 'another' }));
    expect(tools.canApply('condition')).toBe(false);
  });
  it('does not apply uncertain condition or a missing price estimate', async () => {
    const { tools } = page();
    api.run.mockResolvedValue({
      ...result(),
      findings: ['unknown'],
      confidence: 0.2,
      pricing: { suggested: null },
    });
    await tools.run('condition');
    expect(tools.canApply('condition')).toBe(false);
    await tools.run('pricing');
    expect(tools.canApply('pricing')).toBe(false);
  });
  it('clears all cards when a different product is edited or the form is reset', async () => {
    const { fixture, tools } = page();
    await tools.run('seller');
    expect(tools.answer('seller')).toBeDefined();
    fixture.componentRef.setInput('context', 2);
    fixture.detectChanges();
    expect(tools.answers()).toEqual({});
  });
  it('changes the enhanced background locally without calling the model again', async () => {
    const { tools, enhancedPhoto } = page();
    await tools.run('enhance');
    await tools.changeBackground('transparent');
    expect(api.run).toHaveBeenCalledTimes(1);
    expect(enhancedPhoto).toHaveBeenLastCalledWith(
      'data:image/webp;base64,original',
      expect.any(Object),
      'transparent',
    );
    expect(tools.canApply('enhance')).toBe(true);
  });
  it('compares the original against the result and only changes the main photo after approval', async () => {
    const { fixture, tools } = page();
    const apply = vi.fn();
    tools.applyChange.subscribe(apply);
    await tools.run('enhance');
    fixture.detectChanges();
    const images = fixture.nativeElement.querySelectorAll('.photo-comparison img');
    expect(images).toHaveLength(2);
    expect(images[0].getAttribute('src')).toBe('data:image/webp;base64,original');
    expect(images[1].getAttribute('src')).toBe('data:image/webp;base64,enhanced');
    expect(apply).not.toHaveBeenCalled();
    tools.apply('enhance');
    expect(apply).toHaveBeenCalledWith({ photo: 'data:image/webp;base64,enhanced' });
  });
  it('reprocesses the original when changing the background after approval, avoiding repeated enhancement', async () => {
    const { tools, enhancedPhoto } = page();
    tools.applyChange.subscribe(change => { if (change.photo) tools.photo = change.photo; });
    await tools.run('enhance');
    tools.apply('enhance');
    expect(tools.photo).toBe('data:image/webp;base64,enhanced');
    await tools.changeBackground('white');
    expect(enhancedPhoto).toHaveBeenLastCalledWith('data:image/webp;base64,original', expect.any(Object), 'white');
    expect(tools.answer('enhance')?.originalPhoto).toBe('data:image/webp;base64,original');
    expect(tools.canApply('enhance')).toBe(true);
  });
  it('marks approval and re-enables approval after manual edits to the applied value', async () => {
    const { fixture, tools } = page();
    tools.applyChange.subscribe(change => Object.assign(tools.product, change.fields));
    await tools.run('pricing'); tools.apply('pricing');
    fixture.detectChanges();
    expect(tools.approved('pricing')).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-tool="pricing"] .approved').textContent).toContain('Approved');
    expect(tools.canApply('pricing')).toBe(false);
    tools.product.salePrice = 55;
    expect(tools.approved('pricing')).toBe(false);
  });
  it('can price a pending seller suggestion before filling or saving the form', async () => {
    const { tools } = page();
    tools.product = { ...product(), name: '', categoryId: '' };
    tools.categories = [{ id: 'chairs', name: 'Chairs' }];
    expect(tools.canRun('pricing')).toBe(false);
    await tools.run('seller');
    expect(tools.canRun('pricing')).toBe(true);
    await tools.run('pricing');
    expect(api.run).toHaveBeenLastCalledWith('pricing', expect.any(Object), undefined,
      expect.objectContaining({ name: 'White chair', categoryId: 'chairs' }));
    expect(tools.product.name).toBe('');
  });
  it('enables pricing immediately after editing the actual parent form fields', async () => {
    TestBed.overrideProvider(SellerProductService, { useValue: {
      getProducts: () => of([]), ownedCompany: async () => ({ id: 'c1', name: 'Mine' }), pdfWarning: () => '',
    } });
    TestBed.overrideProvider(ProductService, { useValue: { getCategories: () => of([{ id: 'chairs', name: 'Chairs' }]) } });
    TestBed.overrideProvider(AiSessionsApiService, { useValue: {} });
    TestBed.overrideProvider(ActivatedRoute, { useValue: { snapshot: { queryParamMap: convertToParamMap({}) } } });
    const fixture = TestBed.createComponent(ManageProductsComponent);
    fixture.detectChanges(); await fixture.whenStable();
    fixture.componentInstance.startNew(); fixture.detectChanges(); await fixture.whenStable();
    const name: HTMLInputElement = fixture.nativeElement.querySelector('input[name="name"]');
    const category: HTMLSelectElement = fixture.nativeElement.querySelector('select[name="categoryId"]');
    const priceButton: HTMLButtonElement = fixture.nativeElement.querySelector('[data-tool="pricing"] .run-tool');
    expect(priceButton.disabled).toBe(true);
    name.value = 'Table'; name.dispatchEvent(new Event('input'));
    category.value = 'chairs'; category.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(priceButton.disabled).toBe(false);
    name.value = ''; name.dispatchEvent(new Event('input')); await fixture.whenStable();
    expect(priceButton.disabled).toBe(true);
  });
  it.each([false, true])('opens the catalog or the requested new-product editor (create=%s)', async (create) => {
    const save = vi.fn();
    const existing = { ...product(), id: 'p1' };
    TestBed.overrideProvider(SellerProductService, { useValue: {
      getProducts: () => of([existing]), ownedCompany: async () => ({ id: 'c1', name: 'Mine' }), pdfWarning: () => '', saveProduct: save,
    } });
    TestBed.overrideProvider(ProductService, { useValue: { getCategories: () => of([{ id: 'chairs', name: 'Chairs' }]) } });
    TestBed.overrideProvider(AiSessionsApiService, { useValue: {} });
    TestBed.overrideProvider(ActivatedRoute, { useValue: { snapshot: { queryParamMap: convertToParamMap(create ? { create: 'true' } : {}) } } });
    const fixture = TestBed.createComponent(ManageProductsComponent);
    fixture.detectChanges(); await fixture.whenStable();
    const component = fixture.componentInstance;
    const catalog: HTMLElement = fixture.nativeElement.querySelector('.product-catalog');
    const editor: HTMLElement = fixture.nativeElement.querySelector('.product-editor');
    expect(catalog.hidden).toBe(create);
    expect(editor.hidden).toBe(!create);
    component.startNew(); fixture.detectChanges();
    expect(catalog.hidden).toBe(true);
    expect(editor.hidden).toBe(false);
    expect(editor.querySelectorAll('.ai-card')).toHaveLength(4);
    component.form.name = 'Unsaved table';
    component.cancel(); fixture.detectChanges();
    expect(catalog.hidden).toBe(false);
    expect(editor.hidden).toBe(true);
    expect(component.form.name).toBe('');
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    component.edit(existing); fixture.detectChanges();
    expect(editor.hidden).toBe(false);
    expect(component.editingId).toBe('p1');
    expect(component.form.name).toBe('Chair');
    expect(existing.name).toBe('Chair');
    expect(save).not.toHaveBeenCalled();
  });
});
