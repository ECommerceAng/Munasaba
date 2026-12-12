import { of } from 'rxjs';
import { ActivatedRoute } from '@angular/router';
import { AiSessionsApiService } from '@core/api/ai-sessions-api.service';
import { Product, MarketplaceCompany } from '../../marketplace/data-access/marketplace.models';
import { ProductService } from '../../marketplace/data-access/product.service';
import { ManageProductsComponent } from '../pages/manage-products/manage-products';
import { SellerProductService } from './seller-product.service';
import { compactProductForApi, PRODUCT_REQUEST_BYTES, prepareProductPhoto, productPhotos, validatePhotoSelection } from './product-photo';

const existing = {
  id: '1',
  name: 'Chair',
  description: 'Event chair',
  companyId: '5',
  categoryId: '1',
  imageUrl: 'https://example.test/first.jpg',
  images: ['https://example.test/first.jpg', 'https://example.test/second.png'],
  offerType: 'sale',
  salePrice: 20,
  deliveryFee: 0,
  securityDeposit: 0,
  quantity: 5,
  totalQuantity: 5,
  soldQuantity: 0,
  rentedQuantity: 0,
} as Product;

describe('Product photo upload and form persistence', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  function form() {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const updateProduct = vi.fn((_id: string, product: Product) => of(product));
    const service = { updateProduct, getProducts: () => of([]) };
    const page = new ManageProductsComponent(
      service as unknown as SellerProductService,
      {} as ProductService,
      {} as ActivatedRoute,
      {} as AiSessionsApiService,
    );
    page.companies.set([{ id: '5', name: 'Company' } as MarketplaceCompany]);
    page.categories.set([{ id: '1', name: 'Furniture' }]);
    page.edit(existing);
    return { page, updateProduct };
  }
  it('validates the whole batch before accepting unsupported, oversized or excess files', () => {
    expect(() =>
      validatePhotoSelection([new File(['x'], 'image.svg', { type: 'image/svg+xml' })], 0),
    ).toThrow('JPEG');
    expect(() =>
      validatePhotoSelection(
        [new File([new Uint8Array(6 * 1024 * 1024 + 1)], 'large.png', { type: 'image/png' })],
        0,
      ),
    ).toThrow('6 MB');
    const png = new File(['x'], 'photo.png', { type: 'image/png' });
    expect(() => validatePhotoSelection([png, png], 4)).toThrow('up to 5');
  });
  it.each(['sale', 'rent'] as const)('rejects a zero %s price before submitting the product', offerType => {
    const { page, updateProduct } = form();
    page.form.condition = 'good';
    page.form.offerType = offerType;
    if (offerType === 'sale') page.form.salePrice = 0;
    else page.form.dailyRentalPrice = 0;
    page.save();
    expect(updateProduct).not.toHaveBeenCalled();
    expect(page.error()).toContain('above zero');
  });
  it('rasterizes an uploaded PNG into a small alpha-capable image and releases its bitmap', async () => {
    const bitmap = { width: 1600, height: 800, close: vi.fn() };
    const drawImage = vi.fn();
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => bitmap),
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as ReturnType<HTMLCanvasElement['getContext']>);
    const exportImage = vi
      .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
      .mockReturnValue('data:image/webp;base64,AAAA');
    expect(await prepareProductPhoto(new File(['image'], 'photo.png', { type: 'image/png' }))).toBe(
      'data:image/webp;base64,AAAA',
    );
    expect(exportImage).toHaveBeenCalledWith('image/webp', 0.85);
    expect(drawImage.mock.calls[0].slice(1)).toEqual([0, 0, 1024, 512]);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });
  it('uses the photo-size budget rather than the array index for a file selection', async () => {
    const { page } = form();
    const bitmap = { width: 802, height: 1200, close: vi.fn() };
    vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmap));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as unknown as ReturnType<HTMLCanvasElement['getContext']>);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/webp;base64,AAAA');
    await page.selectPhotos({ target: { files: [new File(['png'], 'equipment-enhanced.png', { type: 'image/png' })], value: '' } } as unknown as Event);
    expect(page.photoError()).toBe('');
    expect(page.photos()).toContain('data:image/webp;base64,AAAA');
  });
  it('preserves existing photos on edit and saves removal and main-photo changes', () => {
    const { page, updateProduct } = form();
    expect(page.photos()).toEqual(existing.images);
    page.makeMainPhoto(1);
    page.removePhoto(1);
    page.save();
    expect(updateProduct).toHaveBeenCalledWith(
      '1',
      expect.objectContaining({
        imageUrl: 'https://example.test/second.png',
        images: ['https://example.test/second.png'],
      }),
    );
  });
  it('rejects an invalid selection without deleting the existing product photos', async () => {
    const { page } = form();
    const event = {
      target: {
        files: [new File(['text'], 'notes.txt', { type: 'text/plain' })],
        value: 'notes.txt',
      },
    } as unknown as Event;
    await page.selectPhotos(event);
    expect(page.photos()).toEqual(existing.images);
    expect(page.photoError()).toContain('JPEG');
    expect(page.photosBusy()).toBe(false);
  });
  it('discards an in-flight upload if the product form is cancelled', async () => {
    const { page } = form();
    let finish!: (value: unknown) => void;
    const bitmap = { width: 100, height: 100, close: vi.fn() };
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      ),
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as ReturnType<HTMLCanvasElement['getContext']>);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
      'data:image/webp;base64,AAAA',
    );
    const pending = page.selectPhotos({
      target: { files: [new File(['x'], 'photo.png', { type: 'image/png' })], value: '' },
    } as unknown as Event);
    page.cancel();
    finish(bitmap);
    await pending;
    expect(page.photos()).toEqual([]);
    expect(page.form.imageUrl).toBe('');
    expect(page.photosBusy()).toBe(false);
  });
  it('falls back to the existing single-photo field and removes duplicate photos', () => {
    expect(productPhotos({ imageUrl: existing.imageUrl })).toEqual([existing.imageUrl]);
    expect(productPhotos({ images: ['one', 'one', 'two'], imageUrl: '' })).toEqual(['one', 'two']);
  });
  it('budgets the full UTF-8 request including multiple photos and a duplicated main image', async () => {
    const bitmap = { width: 1600, height: 900, close: vi.fn() };
    vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmap));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as unknown as ReturnType<HTMLCanvasElement['getContext']>);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation((_type, quality) =>
      'data:image/webp;base64,' + 'A'.repeat(Number(quality) > 0.6 ? 40000 : 12000));
    const images = Array.from({ length: 5 }, (_, index) => 'data:image/png;base64,' + 'A'.repeat(100000 + index * 4));
    const compact = await compactProductForApi({ ...existing, description: 'مواصفات طاولة '.repeat(30), images, imageUrl: images[0] });
    expect(new TextEncoder().encode(JSON.stringify(compact)).byteLength).toBeLessThanOrEqual(PRODUCT_REQUEST_BYTES);
    expect(compact.images).toHaveLength(5);
    expect(compact.imageUrl).toMatch(/^data:image\/webp/);
    expect(compact.imageUrl).toBe(compact.images![0]);
    expect(bitmap.close).toHaveBeenCalledTimes(5);
  });
  it('keeps small existing photo URLs without downloading or recompressing them', async () => {
    expect(await compactProductForApi(existing)).toBe(existing);
  });
});
