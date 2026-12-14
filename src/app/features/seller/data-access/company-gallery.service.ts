import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { prepareProductPhoto } from './product-photo';

export const MAX_GALLERY_PHOTOS = 10;
const GALLERY_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SOURCE_BYTES = 15 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const MAX_SIDE = 1600;
/** MockAPI rejects large JSON bodies, so locally stored photos share this budget. */
export const LOCAL_GALLERY_BUDGET = 85_000;

/** Throws a user-facing message when the chosen files cannot be added to the gallery. */
export function validateGallerySelection(files: readonly File[], existingCount: number): void {
  if (!files.length) return;
  if (files.length + existingCount > MAX_GALLERY_PHOTOS)
    throw new Error('companies.galleryLimit');
  if (files.some((file) => !GALLERY_TYPES.includes(file.type)))
    throw new Error('companies.galleryType');
  if (files.some((file) => file.size === 0 || file.size > MAX_SOURCE_BYTES))
    throw new Error('companies.gallerySize');
}

/** Downscale on this device before upload: max 1600px on the long side, WebP. */
export async function shrinkGalleryPhoto(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  try {
    for (const side of [MAX_SIDE, 1200, 900]) {
      const scale = Math.min(1, side / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('companies.galleryPrepare');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.85, 0.7]) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/webp', quality),
        );
        // Some browsers ignore WebP and return PNG; both are accepted by the upload.
        if (blob && GALLERY_TYPES.includes(blob.type) && blob.size <= MAX_UPLOAD_BYTES) return blob;
      }
    }
    throw new Error('companies.gallerySize');
  } finally {
    image.close();
  }
}

/** Uploads company gallery photos to Cloudinary through the dev-server proxy; only URLs are stored. */
@Injectable({ providedIn: 'root' })
export class CompanyGalleryService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  /**
   * Uploads to Cloudinary when it is configured. Without Cloudinary (no keys in .env, or no dev proxy)
   * the photo is shrunk and kept as a small image inside the company record instead.
   * maxLocalLength = characters this photo may use when stored locally.
   */
  async upload(companyId: string, file: File, maxLocalLength: number): Promise<string> {
    try {
      return await this.uploadToCloudinary(companyId, file);
    } catch (error) {
      if (!(error instanceof CloudinaryUnavailable)) throw error;
    }
    if (maxLocalLength < 4000) throw new Error('companies.galleryLocalFull');
    try {
      return await prepareProductPhoto(file, maxLocalLength);
    } catch {
      throw new Error('companies.galleryLocalFull');
    }
  }

  private async uploadToCloudinary(companyId: string, file: File): Promise<string> {
    this.auth.requireAccount(['equipmentOwner', 'serviceProvider'], true);
    const photo = await shrinkGalleryPhoto(file);
    const token = await this.auth.getIdToken();
    if (!token) throw new Error('Sign in with your own verified account.');
    let result: { url: string };
    try {
      result = await firstValueFrom(
        this.http.post<{ url: string }>('/company-gallery-api', photo, {
          headers: {
            'Content-Type': photo.type,
            Authorization: `Bearer ${token}`,
            'X-Company-Id': companyId,
          },
        }),
      );
    } catch (error) {
      // 503 = Cloudinary keys missing; 0/404/504 = dev proxy not running this route.
      if (error instanceof HttpErrorResponse && [0, 404, 503, 504].includes(error.status))
        throw new CloudinaryUnavailable();
      throw new Error(
        error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
          ? error.error.message
          : 'companies.galleryUploadError',
      );
    }
    const url = new URL(result.url);
    if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com')
      throw new Error('companies.galleryUploadError');
    return url.href;
  }
}

class CloudinaryUnavailable extends Error {}
