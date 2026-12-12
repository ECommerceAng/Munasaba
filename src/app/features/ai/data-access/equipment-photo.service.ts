import { Injectable } from '@angular/core';
import { enhanceEquipmentPhoto, PhotoBackground } from './equipment-photo';
import { PhotoAdjustments } from './equipment-ai.models';

@Injectable({ providedIn: 'root' })
export class EquipmentPhotoService {
  private cachedSource = '';
  private cachedCutout?: Promise<string>;

  /** Loaded only for background editing; image pixels stay on this device. */
  private async segment(source: string, progress?: (message: string) => void): Promise<string> {
    progress?.('Preparing the background-removal model…');
    const { removeBackground } = await import('@imgly/background-removal');
    const blob = await removeBackground(source, {
      model: 'isnet_quint8',
      device: 'cpu',
      proxyToWorker: false,
      output: { format: 'image/png', quality: 1 },
      progress: (key) =>
        progress?.(
          key.startsWith('fetch:')
            ? 'Downloading the background-removal model. The first run takes longer…'
            : 'Separating the product from its background…',
        ),
    });
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Could not read the processed photo.'));
      reader.readAsDataURL(blob);
    });
  }

  async enhance(
    source: string,
    settings: PhotoAdjustments,
    background: PhotoBackground,
    progress?: (message: string) => void,
  ): Promise<string> {
    let prepared = source;
    if (background !== 'original') {
      if (this.cachedSource !== source || !this.cachedCutout) {
        this.cachedSource = source;
        const pending = this.segment(source, progress);
        this.cachedCutout = pending;
        pending.catch(() => {
          if (this.cachedCutout === pending) this.cachedCutout = undefined;
        });
      }
      try {
        prepared = await this.cachedCutout!;
      } catch {
        throw new Error(
          'Could not remove the background. Check your connection for the first model download, then retry. Your original photo is unchanged.',
        );
      }
    }
    progress?.('Balancing lighting and refining product detail…');
    // Let the loading state render before the short, bounded pixel-processing pass.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    return enhanceEquipmentPhoto(prepared, settings, background);
  }
}
