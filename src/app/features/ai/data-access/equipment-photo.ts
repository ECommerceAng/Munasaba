import { PhotoAdjustments } from './equipment-ai.models';

export type PhotoBackground = 'original' | 'white' | 'transparent';

export async function readEquipmentPhoto(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 6 * 1024 * 1024)
    throw new Error('Choose a JPEG, PNG or WebP photo smaller than 6 MB.');
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Your browser cannot prepare this photo.');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return file.type === 'image/jpeg'
    ? canvas.toDataURL('image/jpeg', 0.88)
    : canvas.toDataURL('image/png');
}

/** Applies the model's bounded adjustments locally; it does not generate or invent equipment details. */
export async function enhanceEquipmentPhoto(
  source: string,
  settings: PhotoAdjustments,
  background: PhotoBackground,
): Promise<string> {
  const image = new Image();
  image.src = source;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser cannot edit this photo.');
  const brightness = Math.max(0.8, Math.min(1.3, settings.brightness));
  const contrast = Math.max(0.8, Math.min(1.3, settings.contrast));
  ctx.filter = `brightness(${brightness}) contrast(${contrast})`;
  ctx.drawImage(image, 0, 0);
  ctx.filter = 'none';
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = frame.data;
  const width = canvas.width;
  const height = canvas.height;
  applyPhotoBackground(data, width, height, background);
  const amount = Math.max(0, Math.min(0.35, settings.sharpness));
  if (amount) {
    const original = new Uint8ClampedArray(data);
    for (let y = 1; y < height - 1; y++)
      for (let x = 1; x < width - 1; x++) {
        const p = y * width + x;
        if ([p, p - 1, p + 1, p - width, p + width].some((n) => data[n * 4 + 3] < 250)) continue;
        for (let c = 0; c < 3; c++)
          data[p * 4 + c] =
            original[p * 4 + c] * (1 + 4 * amount) -
            amount *
              (original[(p - 1) * 4 + c] +
                original[(p + 1) * 4 + c] +
                original[(p - width) * 4 + c] +
                original[(p + width) * 4 + c]);
      }
  }
  ctx.putImageData(frame, 0, 0);
  return canvas.toDataURL('image/png');
}

/** Composite the segmentation model's transparent output; never guess background pixels by colour. */
export function applyPhotoBackground(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  background: PhotoBackground,
): void {
  if (background === 'white') {
    for (let p = 0; p < width * height; p++) {
      const alpha = data[p * 4 + 3] / 255;
      for (let c = 0; c < 3; c++) data[p * 4 + c] = data[p * 4 + c] * alpha + 255 * (1 - alpha);
      data[p * 4 + 3] = 255;
    }
  }
}
