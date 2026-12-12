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

/** A bounded studio correction, measured from the actual pixels rather than model guesses alone. */
export async function enhanceEquipmentPhoto(
  source: string,
  settings: PhotoAdjustments,
  background: PhotoBackground,
): Promise<string> {
  const image = new Image();
  image.src = source;
  await image.decode();
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser cannot edit this photo.');
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = frame.data;
  const width = canvas.width;
  const height = canvas.height;
  // Correct the foreground first. White compositing must not bias exposure or sharpen the mask.
  improveEquipmentPixels(data, width, height, settings);
  applyPhotoBackground(data, width, height, background);
  ctx.putImageData(frame, 0, 0);
  return canvas.toDataURL('image/png');
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const finite = (value: number, fallback: number) => (Number.isFinite(value) ? value : fallback);

/** Alpha-weighted separable box blur: linear time, including at large radii. */
function blurLuminance(
  values: Float32Array,
  alpha: Float32Array,
  width: number,
  height: number,
  radius: number,
): Float32Array {
  const horizontal = new Float32Array(values.length);
  const weights = new Float32Array(values.length);
  const output = new Float32Array(values.length);
  for (let y = 0; y < height; y++) {
    let sum = 0,
      weight = 0;
    for (let x = -radius; x < width; x++) {
      const add = x + radius,
        remove = x - radius - 1;
      if (add < width) {
        const p = y * width + add;
        sum += values[p] * alpha[p];
        weight += alpha[p];
      }
      if (remove >= 0) {
        const p = y * width + remove;
        sum -= values[p] * alpha[p];
        weight -= alpha[p];
      }
      if (x >= 0) {
        horizontal[y * width + x] = sum;
        weights[y * width + x] = weight;
      }
    }
  }
  for (let x = 0; x < width; x++) {
    let sum = 0,
      weight = 0;
    for (let y = -radius; y < height; y++) {
      const add = y + radius,
        remove = y - radius - 1;
      if (add < height) {
        sum += horizontal[add * width + x];
        weight += weights[add * width + x];
      }
      if (remove >= 0) {
        sum -= horizontal[remove * width + x];
        weight -= weights[remove * width + x];
      }
      if (y >= 0) output[y * width + x] = weight > 0.001 ? sum / weight : values[y * width + x];
    }
  }
  return output;
}

/** Exposure, shadow recovery, noise control and two-scale detail without altering shapes or alpha. */
export function improveEquipmentPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  settings: PhotoAdjustments,
): void {
  const count = width * height;
  const luminance = new Float32Array(count);
  const alpha = new Float32Array(count);
  const histogram = new Float64Array(256);
  let weight = 0;
  for (let p = 0; p < count; p++) {
    const i = p * 4;
    luminance[p] = data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722;
    alpha[p] = data[i + 3] / 255;
    // Feathered cutout edges and invisible RGB must not dictate exposure.
    if (data[i + 3] >= 240) {
      histogram[Math.round(luminance[p])]++;
      weight++;
    }
  }
  if (!weight) return;
  const percentile = (fraction: number) => {
    let total = 0;
    for (let i = 0; i < 256; i++) {
      total += histogram[i];
      if (total >= weight * fraction) return i;
    }
    return 255;
  };
  const low = percentile(0.02),
    median = percentile(0.5),
    high = percentile(0.98);
  // Never stretch a black product to white or exaggerate a nearly uniform surface.
  const black = high - low > 45 ? Math.min(low, 14) : 0;
  const stretch = high - low > 45 ? Math.min(1.2, 255 / Math.max(210, high - black)) : 1;
  const lift = clamp((120 - median) * 0.45, 0, 28) * (high > 225 ? 0.4 : 1);
  const brightness = clamp(finite(settings.brightness, 1), 0.8, 1.3);
  const contrast = clamp(finite(settings.contrast, 1), 0.8, 1.3);
  const tone = new Float32Array(count);
  for (let p = 0; p < count; p++) {
    const value = luminance[p];
    let corrected = clamp((value - black) * stretch, 0, 255);
    const middle = 4 * (corrected / 255) * (1 - corrected / 255);
    corrected += lift * middle;
    // Model hints are bounded secondary corrections; highlights retain headroom.
    corrected += (brightness - 1) * value * 0.65 * (1 - corrected / 255);
    corrected += (contrast - 1) * (corrected - 128) * middle * 0.65;
    tone[p] = clamp(corrected, 0, 255);
  }
  const fine = blurLuminance(tone, alpha, width, height, 1);
  const broad = blurLuminance(
    tone,
    alpha,
    width,
    height,
    Math.max(2, Math.round(Math.min(width, height) / 160)),
  );
  const sharpness = 0.3 + clamp(finite(settings.sharpness, 0.15), 0, 0.35) * 0.8;
  for (let p = 0; p < count; p++) {
    const i = p * 4,
      original = luminance[p];
    if (data[i + 3] === 0 || original < 1) continue;
    const detail = tone[p] - fine[p];
    // Suppress low-amplitude noise; only sharpen real edges, with capped halo strength.
    const denoise = Math.abs(detail) < 3 ? -detail * 0.65 : 0;
    const sharpen = Math.abs(detail) > 3 ? clamp(detail * sharpness, -8, 8) : 0;
    const clarity = clamp((tone[p] - broad[p]) * 0.18, -4, 4);
    const target = clamp(tone[p] + (denoise + sharpen + clarity) * alpha[p], 0, 255);
    // A single luminance gain preserves hue, including neutral whites; limit it before clipping.
    const gain = Math.min(target / original, 255 / Math.max(data[i], data[i + 1], data[i + 2], 1));
    data[i] *= gain;
    data[i + 1] *= gain;
    data[i + 2] *= gain;
  }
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
