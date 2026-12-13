import { ElementRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CurrencyService } from '@core/i18n/currency.service';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductDetailsComponent } from './product-details';
import { Product } from '../../data-access/marketplace.models';

function sharingPage() {
  const page = new ProductDetailsComponent(null!, null!, null!, null!, null!, null!, null!, null!, TestBed.inject(CurrencyService));
  page.shareDialog = new ElementRef({ open: true, showModal: vi.fn(), close: vi.fn() } as unknown as HTMLDialogElement);
  page.product.set({ id: '1', name: 'Event Chair', description: 'White folding chair', salePrice: 25, offerType: 'sale', imageUrl: 'https://example.test/chair.webp' } as Product);
  return page;
}
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('Real product sharing', () => {
  it('includes the selected currency in the shared product price', async () => {
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => new Blob(['photo'], { type: 'image/jpeg' }) })));
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:price');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const page = sharingPage();
    const previous = page.currency.currency();
    try {
      page.currency.apply('USD');
      await page.share();
      expect(page.shareData()?.text).toContain('$35.25');
      expect(page.product()?.salePrice).toBe(25);
    } finally { page.currency.apply(previous); page.closeShare(); }
  });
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
    page.closeShare();
    expect(revoke).toHaveBeenCalledWith('blob:product-photo');
  });
  it('passes the actual image together with the product name, description, price and link', async () => {
    const nativeShare = vi.fn(async () => {});
    vi.stubGlobal('navigator', { share: nativeShare, canShare: () => true });
    const page = sharingPage();
    page.shareData.set({ title: 'Event Chair', text: 'White chair · 25 JOD', url: 'https://munasaba.test/marketplace/products/1', image: '' });
    const photo = new File(['photo'], 'chair.webp', { type: 'image/webp' });
    page.sharePhoto.set(photo);
    await page.shareWithApps();
    expect(nativeShare).toHaveBeenCalledWith({ files: [photo], title: 'Event Chair', text: 'White chair · 25 JOD', url: 'https://munasaba.test/marketplace/products/1' });
  });
  it.each(['whatsapp', 'telegram'] as const)('opens %s with all product details and copies the image bytes for pasting', async app => {
    const write = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { write } });
    vi.stubGlobal('ClipboardItem', class { constructor(readonly data: Record<string, Blob>) {} });
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const page = sharingPage();
    const caption = 'Nesting Tables Set\nThree wooden tables & circular tops\n$141.00';
    const productUrl = 'https://munasaba.test/marketplace/products/1';
    page.shareData.set({ title: 'Nesting Tables Set', text: caption, url: productUrl, image: '' });
    page.sharePhoto.set(new File(['image'], 'tables.jpg', { type: 'image/jpeg' }));
    page.sharePhotoUrl.set('blob:tables');
    const png = new Blob(['real image bytes'], { type: 'image/png' });
    page.shareClipboardPhoto.set(png);
    await page.shareToApp(app);
    expect(write).toHaveBeenCalledWith([expect.objectContaining({ data: { 'image/png': png } })]);
    const url = new URL(open.mock.calls[0][0] as string);
    expect(url.hostname).toBe(app === 'whatsapp' ? 'wa.me' : 't.me');
    expect(url.searchParams.get('text')).toContain(caption);
    expect(app === 'whatsapp' ? url.searchParams.get('text') : url.searchParams.get('url')).toContain(productUrl);
    expect(open).toHaveBeenCalledWith(expect.any(String), '_blank', 'noopener,noreferrer');
    expect(page.shareError()).toContain('paste the photo');
    expect(page.shareBusy()).toBe(false);
  });
  it('offers attaching the downloaded photo when clipboard permission is denied', async () => {
    vi.stubGlobal('navigator', { clipboard: { write: vi.fn(async () => { throw new Error('Denied'); }) } });
    vi.stubGlobal('ClipboardItem', class { constructor(readonly data: Record<string, Blob>) {} });
    vi.spyOn(window, 'open').mockReturnValue(null);
    const page = sharingPage();
    page.shareData.set({ title: 'Chair', text: 'Chair\n25 JOD', url: 'https://munasaba.test/products/1', image: '' });
    page.sharePhoto.set(new File(['photo'], 'chair.jpg', { type: 'image/jpeg' }));
    page.sharePhotoUrl.set('blob:chair');
    page.shareClipboardPhoto.set(new Blob(['png'], { type: 'image/png' }));
    await page.shareToApp('whatsapp');
    expect(page.shareError()).toContain('Photo copying was blocked');
    expect(page.shareBusy()).toBe(false);
  });
  it('downloads the actual file before opening the app when image clipboard is unavailable', async () => {
    vi.stubGlobal('navigator', {});
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const page = sharingPage();
    page.shareData.set({ title: 'Chair', text: 'Chair\n25 JOD', url: 'https://munasaba.test/products/1', image: '' });
    page.sharePhoto.set(new File(['photo'], 'chair.jpg', { type: 'image/jpeg' }));
    page.sharePhotoUrl.set('blob:chair');
    await page.shareToApp('whatsapp');
    expect(download).toHaveBeenCalledOnce();
    const downloadedFile = download.mock.instances[0] as HTMLAnchorElement;
    expect(downloadedFile.href).toBe('blob:chair');
    expect(downloadedFile.download).toBe('chair.jpg');
    expect(open).toHaveBeenCalledOnce();
    expect(page.shareError()).toContain('attach the downloaded photo');
  });
  it('keeps sharing choices available when a user cancels the native dialog', async () => {
    vi.stubGlobal('navigator', { canShare: () => true, share: vi.fn(async () => { throw new DOMException('Cancelled', 'AbortError'); }) });
    const page = sharingPage();
    page.shareData.set({ title: 'Chair', text: '', url: 'https://munasaba.test/marketplace/products/1', image: '' });
    page.sharePhoto.set(new File(['photo'], 'chair.jpg', { type: 'image/jpeg' }));
    await page.shareWithApps();
    expect(page.shareData()).not.toBeNull();
    expect(page.shareError()).toBe('');
  });
  it('does not silently send only a link when the device cannot attach the photo', async () => {
    const nativeShare = vi.fn();
    vi.stubGlobal('navigator', { share: nativeShare, canShare: () => false });
    const page = sharingPage();
    page.shareData.set({ title: 'Chair', text: 'Chair', url: 'https://munasaba.test/marketplace/products/1', image: '' });
    page.sharePhoto.set(new File(['photo'], 'chair.jpg', { type: 'image/jpeg' }));
    await page.shareWithApps();
    expect(nativeShare).not.toHaveBeenCalled();
    expect(page.shareError()).toBe('Download the photo and attach it in your app.');
    expect(page.sharePhoto()).not.toBeNull();
  });
  it('waits until the photo is prepared instead of sharing an incomplete payload', async () => {
    const nativeShare = vi.fn();
    vi.stubGlobal('navigator', { share: nativeShare, canShare: () => true });
    const page = sharingPage();
    page.shareData.set({ title: 'Chair', text: 'Chair', url: 'https://munasaba.test/marketplace/products/1', image: '' });
    page.sharePhotoLoading.set(true);
    await page.shareWithApps();
    expect(nativeShare).not.toHaveBeenCalled();
  });
  it('copies PNG image bytes for pasting into a web messaging app instead of copying text', async () => {
    const write = vi.fn(async () => {}), writeText = vi.fn();
    vi.stubGlobal('navigator', { clipboard: { write, writeText } });
    vi.stubGlobal('ClipboardItem', class { constructor(readonly data: Record<string, Blob>) {} });
    const page = sharingPage();
    const png = new Blob(['actual image'], { type: 'image/png' });
    page.shareClipboardPhoto.set(png);
    await page.copySharePhoto();
    expect(write).toHaveBeenCalledWith([expect.objectContaining({ data: { 'image/png': png } })]);
    expect(writeText).not.toHaveBeenCalled();
    expect(page.shareError()).toBe('Photo copied. Paste it in your app.');
    page.closeShare();
    expect(page.shareClipboardPhoto()).toBeNull();
  });
  it('offers downloading the image if clipboard permission is refused without falling back to text', async () => {
    const writeText = vi.fn();
    vi.stubGlobal('navigator', { clipboard: { write: vi.fn(async () => { throw new Error('Denied'); }), writeText } });
    vi.stubGlobal('ClipboardItem', class { constructor(readonly data: Record<string, Blob>) {} });
    const page = sharingPage();
    page.shareClipboardPhoto.set(new Blob(['image'], { type: 'image/png' }));
    await page.copySharePhoto();
    expect(writeText).not.toHaveBeenCalled();
    expect(page.shareError()).toBe('Download the photo and attach it in your app.');
  });
  it('prepares catalog WebP as a smaller JPEG attachment without altering the stored product photo', async () => {
    vi.stubGlobal('navigator', { share: vi.fn(), canShare: () => true });
    const bitmap = { width: 3200, height: 1600, close: vi.fn() };
    vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmap));
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => new Blob(['webp'], { type: 'image/webp' }) })));
    const drawing = { fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: '' };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(drawing as unknown as ReturnType<HTMLCanvasElement['getContext']>);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['jpeg'], { type: 'image/jpeg' })));
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:jpeg');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const page = sharingPage();
    await page.share();
    expect(page.sharePhoto()?.type).toBe('image/jpeg');
    expect(drawing.drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 1600, 800);
    expect(bitmap.close).toHaveBeenCalled();
    expect(page.product()?.imageUrl).toBe('https://example.test/chair.webp');
    page.closeShare();
  });
});
