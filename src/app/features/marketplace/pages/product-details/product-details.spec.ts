import { ElementRef } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductDetailsComponent } from './product-details';
import { Product } from '../../data-access/marketplace.models';

function sharingPage() {
  const page = new ProductDetailsComponent(null!, null!, null!, null!, null!, null!, null!, null!);
  page.shareDialog = new ElementRef({ open: true, showModal: vi.fn(), close: vi.fn() } as unknown as HTMLDialogElement);
  page.product.set({ id: '1', name: 'Event Chair', description: 'White folding chair', salePrice: 25, offerType: 'sale', imageUrl: 'https://example.test/chair.webp' } as Product);
  return page;
}
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('Real product sharing', () => {
  it('opens sharing choices and prepares a photo without silently copying or posting anything', async () => {
    const copy = vi.fn();
    vi.stubGlobal('navigator', { clipboard: { writeText: copy } });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => new Blob(['image'], { type: 'image/webp' }) })));
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:product-photo');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const page = sharingPage();
    await page.share();
    expect(page.shareDialog!.nativeElement.showModal).toHaveBeenCalled();
    expect(page.sharePhoto()?.type).toBe('image/webp');
    expect(copy).not.toHaveBeenCalled();
    expect(page.shareHref('whatsapp')).toContain(encodeURIComponent('Event Chair'));
    expect(page.shareHref('facebook')).toContain(encodeURIComponent('/marketplace/products/1'));
    page.closeShare();
    expect(revoke).toHaveBeenCalledWith('blob:product-photo');
  });
  it('shares the product photo and details through the native device dialog when files are supported', async () => {
    const nativeShare = vi.fn(async () => {});
    vi.stubGlobal('navigator', { share: nativeShare, canShare: () => true });
    const page = sharingPage();
    page.shareData.set({ title: 'Event Chair', text: 'White chair · 25 JOD', url: 'https://munasaba.test/marketplace/products/1', image: '' });
    const photo = new File(['photo'], 'chair.webp', { type: 'image/webp' });
    page.sharePhoto.set(photo);
    await page.shareWithApps();
    expect(nativeShare).toHaveBeenCalledWith({ title: 'Event Chair', text: 'White chair · 25 JOD\nhttps://munasaba.test/marketplace/products/1', files: [photo] });
  });
  it('keeps sharing choices available when a user cancels the native dialog', async () => {
    vi.stubGlobal('navigator', { share: vi.fn(async () => { throw new DOMException('Cancelled', 'AbortError'); }) });
    const page = sharingPage();
    page.shareData.set({ title: 'Chair', text: '', url: 'https://munasaba.test/marketplace/products/1', image: '' });
    await page.shareWithApps();
    expect(page.shareData()).not.toBeNull();
    expect(page.shareError()).toBe('');
  });
});
