import { TestBed } from '@angular/core/testing';
import { applyPhotoBackground } from './equipment-photo';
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
