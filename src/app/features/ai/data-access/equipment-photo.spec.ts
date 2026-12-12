import { TestBed } from '@angular/core/testing';
import { applyPhotoBackground, improveEquipmentPixels } from './equipment-photo';
import { EquipmentPhotoService } from './equipment-photo.service';
import { PhotoAdjustments } from './equipment-ai.models';

const settings: PhotoAdjustments = {
  brightness: 1,
  contrast: 1,
  sharpness: 0,
  plainBackground: false,
};
const mask = () =>
  new Uint8ClampedArray([30, 40, 50, 0, 255, 255, 255, 255, 100, 100, 100, 128, 10, 20, 30, 255]);
describe('Equipment photo segmentation and export', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  function editor() {
    vi.stubGlobal(
      'Image',
      class {
        src = '';
        width = 2;
        height = 2;
        decode = async () => {};
      },
    );
    const pixels = mask();
    const context = {
      filter: '',
      drawImage: vi.fn(),
      getImageData: () => ({ data: pixels }),
      putImageData: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      context as unknown as ReturnType<HTMLCanvasElement['getContext']>,
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
      'data:image/png;base64,result',
    );
    const service = TestBed.inject(EquipmentPhotoService);
    const segment = vi
      .spyOn(
        service as unknown as { segment: (source: string, progress?: unknown) => Promise<string> },
        'segment',
      )
      .mockResolvedValue('data:image/png;base64,masked');
    return { service, segment, pixels };
  }
  it('preserves model alpha and white product details on complex backgrounds', () => {
    const data = mask(),
      before = data.slice();
    applyPhotoBackground(data, 2, 2, 'transparent');
    expect(data).toEqual(before);
    expect(data[7]).toBe(255);
  });
  it('composites transparent and partially transparent edges onto white', () => {
    const data = mask();
    applyPhotoBackground(data, 2, 2, 'white');
    expect([...data.slice(0, 4)]).toEqual([255, 255, 255, 255]);
    expect(data[8]).toBeGreaterThan(100);
    expect([data[3], data[7], data[11], data[15]]).toEqual([255, 255, 255, 255]);
  });
  it('uses real segmentation even when Ollama reports a non-uniform backdrop', async () => {
    const { service, segment, pixels } = editor();
    await expect(service.enhance('source', settings, 'transparent')).resolves.toContain(
      'data:image/png',
    );
    expect(segment).toHaveBeenCalledWith('source', undefined);
    expect(pixels[3]).toBe(0);
  });
  it('reuses the same mask when switching between transparent and white', async () => {
    const { service, segment } = editor();
    await service.enhance('source', settings, 'transparent');
    await service.enhance('source', settings, 'white');
    expect(segment).toHaveBeenCalledTimes(1);
    await service.enhance('another photo', settings, 'transparent');
    expect(segment).toHaveBeenCalledTimes(2);
  });
  it('does not download or run segmentation for original-background adjustments', async () => {
    const { service, segment } = editor();
    await service.enhance('source', settings, 'original');
    expect(segment).not.toHaveBeenCalled();
  });
  it('allows retrying a failed model load without returning a fake cutout', async () => {
    const { service, segment } = editor();
    segment.mockRejectedValueOnce(new Error('download failed'));
    await expect(service.enhance('source', settings, 'transparent')).rejects.toThrow(
      'original photo is unchanged',
    );
    await expect(service.enhance('source', settings, 'transparent')).resolves.toContain(
      'data:image/png',
    );
    expect(segment).toHaveBeenCalledTimes(2);
  });
});

describe('Adaptive product photo finishing', () => {
  const photo = (width: number, height: number, pixel: (x: number, y: number) => number[]) => {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) data.set(pixel(x, y), (y * width + x) * 4);
    return data;
  };
  it('makes underexposed detail visibly brighter even when the AI returns neutral adjustments', () => {
    const data = photo(64, 32, (x) => [40 + x, 40 + x, 40 + x, 255]);
    const middle = (16 * 64 + 32) * 4;
    const before = data[middle];
    improveEquipmentPixels(data, 64, 32, settings);
    expect(data[middle]).toBeGreaterThan(before + 12);
    expect(data[middle]).toBeLessThan(before + 50);
  });
  it('restores a washed-out tonal range without clipping highlights or crushing black detail', () => {
    const data = photo(128, 32, (x) => [55 + x, 55 + x, 55 + x, 255]);
    improveEquipmentPixels(data, 128, 32, settings);
    expect(data[127 * 4] - data[0]).toBeGreaterThan(140);
    expect(data[0]).toBeGreaterThan(20);
    expect(data[127 * 4]).toBeLessThan(250);
  });
  it('keeps transparent and feathered edges intact and ignores hidden RGB during exposure analysis', () => {
    const subject = photo(16, 16, () => [65, 45, 30, 255]);
    const larger = photo(32, 16, (x) => (x < 16 ? [65, 45, 30, 255] : [255, 255, 255, 0]));
    larger.set([80, 50, 30, 128], (31 + 15 * 32) * 4);
    const alpha = larger.filter((_, i) => i % 4 === 3);
    improveEquipmentPixels(subject, 16, 16, settings);
    improveEquipmentPixels(larger, 32, 16, settings);
    expect([...larger.slice(0, 4)]).toEqual([...subject.slice(0, 4)]);
    expect(larger.filter((_, i) => i % 4 === 3)).toEqual(alpha);
    expect([...larger.slice(16 * 4, 17 * 4)]).toEqual([255, 255, 255, 0]);
  });
  it('retains product hue and neutral whites rather than tinting the whole photo', () => {
    const data = photo(40, 30, (x) => (x < 20 ? [120, 60, 30, 255] : [255, 255, 255, 255]));
    improveEquipmentPixels(data, 40, 30, settings);
    const offset = 5 * 4;
    expect(data[offset] / data[offset + 1]).toBeCloseTo(2, 1);
    expect(data[offset + 1] / data[offset + 2]).toBeCloseTo(2, 1);
    expect([...data.slice(30 * 4, 31 * 4)]).toEqual([255, 255, 255, 255]);
  });
  it('reduces low-level luminance noise instead of sharpening every small fluctuation', () => {
    const data = photo(32, 32, (x, y) => {
      const value = (x + y) % 2 ? 130 : 134;
      return [value, value, value, 255];
    });
    improveEquipmentPixels(data, 32, 32, settings);
    const a = (16 * 32 + 16) * 4,
      b = a + 4;
    expect(Math.abs(data[a] - data[b])).toBeLessThan(4);
  });
  it('defines real edges with bounded sharpening instead of bright halos', () => {
    const data = photo(64, 32, (x) => {
      const value = x < 32 ? 100 : 170;
      return [value, value, value, 255];
    });
    improveEquipmentPixels(data, 64, 32, settings);
    const at = (x: number) => data[(16 * 64 + x) * 4];
    expect(at(32) - at(31)).toBeGreaterThan(at(40) - at(20));
    expect(Math.abs(at(32) - at(40))).toBeLessThanOrEqual(12);
    expect(Math.abs(at(31) - at(20))).toBeLessThanOrEqual(12);
  });
  it('handles non-finite model hints without corrupting pixels and preserves tiny images', () => {
    const data = new Uint8ClampedArray([110, 110, 110, 255]);
    improveEquipmentPixels(data, 1, 1, {
      ...settings,
      brightness: NaN,
      contrast: Infinity,
      sharpness: NaN,
    });
    expect(data[0]).toBeGreaterThanOrEqual(110);
    expect(data[0]).toBeLessThan(125);
    expect(data[3]).toBe(255);
    const transparent = new Uint8ClampedArray([15, 20, 30, 0]);
    improveEquipmentPixels(transparent, 1, 1, settings);
    expect([...transparent]).toEqual([15, 20, 30, 0]);
  });
});
