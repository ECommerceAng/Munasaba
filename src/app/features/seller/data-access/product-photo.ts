import { Product } from '../../marketplace/data-access/marketplace.models';

export const MAX_PRODUCT_PHOTOS = 5;
// Conservative JSON request budget, including base64 overhead and the main-photo copy.
export const PRODUCT_REQUEST_BYTES = 90_000;
const MAX_FILE_BYTES = 6 * 1024 * 1024;
const MAX_PHOTO_LENGTH = 120_000;

export function productPhotos(product: Pick<Product, 'images' | 'imageUrl'>): string[] {
  const images = Array.isArray(product.images)
    ? product.images
    : product.images
      ? [product.images]
      : [];
  return [...new Set((images.length ? images : [product.imageUrl]).filter(Boolean))];
}

export function validatePhotoSelection(files: readonly File[], existingCount: number): void {
  if (files.length + existingCount > MAX_PRODUCT_PHOTOS)
    throw new Error('You can add up to 5 product photos. Remove a photo before adding more.');
  if (files.some((file) => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)))
    throw new Error('Choose JPEG, PNG or WebP image files.');
  if (files.some((file) => file.size === 0 || file.size > MAX_FILE_BYTES))
    throw new Error('Each photo must be a non-empty image smaller than 6 MB.');
}

/** Store a small image in the existing MockAPI JSON record, retaining alpha with WebP/PNG. */
export async function prepareProductPhoto(
  file: File,
  maxLength = MAX_PHOTO_LENGTH,
): Promise<string> {
  validatePhotoSelection([file], 0);
  const image = await createImageBitmap(file);
  try {
    for (const maximum of [1024, 768, 512, 384, 256, 192]) {
      const scale = Math.min(1, maximum / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Your browser cannot prepare this photo.');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.85, 0.7, 0.55, 0.4]) {
        const photo = canvas.toDataURL('image/webp', quality);
        if (photo.length <= maxLength && /^data:image\/(webp|png);base64,/.test(photo))
          return photo;
      }
    }
    throw new Error('This photo is too detailed to save. Choose a smaller image.');
  } finally {
    image.close();
  }
}

/** Compress once before saving. Browsers decode WebP natively when displaying the record. */
export async function compactProductForApi(product: Product): Promise<Product> {
  const size = (value: Product) => new TextEncoder().encode(JSON.stringify(value)).byteLength;
  if (size(product) <= PRODUCT_REQUEST_BYTES) return product;
  const photos = productPhotos(product);
  const embedded = photos.filter((photo) => photo.startsWith('data:image/'));
  if (!embedded.length)
    throw new Error('Product details are too large. Shorten the description or specifications.');
  const base = {
    ...product,
    imageUrl: '',
    images: photos.map((photo) => (photo.startsWith('data:image/') ? '' : photo)),
  };
  const copies = embedded.length + (photos[0]?.startsWith('data:image/') ? 1 : 0);
  const allowance = Math.floor((PRODUCT_REQUEST_BYTES - size(base) - 2048) / copies);
  if (allowance < 2000)
    throw new Error('Product details are too large. Shorten the description or specifications.');
  const images = await Promise.all(
    photos.map(async (photo) => {
      if (!photo.startsWith('data:image/')) return photo;
      const [header, encoded] = photo.split(',');
      const type = header.match(/^data:(image\/(?:jpeg|png|webp));base64$/)?.[1];
      if (!type || !encoded) throw new Error('Choose JPEG, PNG or WebP image files.');
      const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
      return prepareProductPhoto(new File([bytes], 'product-photo', { type }), allowance);
    }),
  );
  const compact = { ...product, images, imageUrl: images[0] || '' };
  if (size(compact) > PRODUCT_REQUEST_BYTES)
    throw new Error('The combined photos are too large. Remove a photo or choose smaller images.');
  return compact;
}
