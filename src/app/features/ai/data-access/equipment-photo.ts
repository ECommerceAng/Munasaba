import { PhotoAdjustments } from './equipment-ai.models';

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
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas.toDataURL('image/jpeg', 0.88);
}

/** Applies the model's bounded adjustments locally; it does not generate or invent equipment details. */
export async function enhanceEquipmentPhoto(
  source: string,
  settings: PhotoAdjustments,
  cleanBackground: boolean,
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
  if (cleanBackground) {
    if (!settings.plainBackground)
      throw new Error('Use background cleanup only with a plain backdrop.');
    const corners = [0, width - 1, (height - 1) * width, width * height - 1];
    const rgb = [0, 1, 2].map((c) => corners.reduce((sum, p) => sum + data[p * 4 + c], 0) / 4);
    if (corners.some((p) => [0, 1, 2].some((c) => Math.abs(data[p * 4 + c] - rgb[c]) > 35)))
      throw new Error('The background is not uniform enough for reliable cleanup.');
    const visited = new Uint8Array(width * height);
    const queue = new Int32Array(width * height);
    let head = 0,
      tail = 0;
    const add = (p: number) => {
      if (p < 0 || p >= visited.length || visited[p]) return;
      visited[p] = 1;
      if ([0, 1, 2].every((c) => Math.abs(data[p * 4 + c] - rgb[c]) < 35)) queue[tail++] = p;
    };
    for (let x = 0; x < width; x++) {
      add(x);
      add((height - 1) * width + x);
    }
    for (let y = 0; y < height; y++) {
      add(y * width);
      add(y * width + width - 1);
    }
    while (head < tail) {
      const p = queue[head++];
      data[p * 4] = data[p * 4 + 1] = data[p * 4 + 2] = 255;
      if (p % width) add(p - 1);
      if (p % width < width - 1) add(p + 1);
      add(p - width);
      add(p + width);
    }
  }
  const amount = Math.max(0, Math.min(0.35, settings.sharpness));
  if (amount) {
    const original = new Uint8ClampedArray(data);
    for (let y = 1; y < height - 1; y++)
      for (let x = 1; x < width - 1; x++) {
        const p = y * width + x;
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
  return canvas.toDataURL('image/jpeg', 0.92);
}
