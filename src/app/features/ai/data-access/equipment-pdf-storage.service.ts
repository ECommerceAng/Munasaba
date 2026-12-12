import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { SellerProductService } from '../../seller/data-access/seller-product.service';
import { DOCUMENT } from '@angular/common';
import { LanguageService } from '@core/i18n/language.service';
import { RentalService } from '../../rentals/data-access/rental.service';
import { getProductImage } from '../../marketplace/data-access/marketplace.models';
import { createEquipmentPdf } from './equipment-report';

@Injectable({ providedIn: 'root' })
export class EquipmentPdfStorageService {
  private auth = inject(AuthService);
  private seller = inject(SellerProductService);
  private http = inject(HttpClient);
  private document = inject(DOCUMENT);
  private language = inject(LanguageService);
  private rentals = inject(RentalService);
  private font?: Promise<ArrayBuffer>;

  async createReport(productId: string): Promise<{ data: string; photoMissing: boolean }> {
    const owner = this.auth.requireAccount(['equipmentOwner']);
    const product = await firstValueFrom(this.seller.getProduct(productId));
    const rentals = await firstValueFrom(
      this.rentals.listRentals({ companyId: product.companyId }),
    );
    this.font ||= fetch('/Amiri-Regular.ttf')
      .then((response) => {
        if (!response.ok) throw new Error('Could not load the PDF font. Please retry.');
        return response.arrayBuffer();
      })
      .catch((error) => {
        this.font = undefined;
        throw error;
      });
    let photo: string | undefined;
    try {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.src = getProductImage(product);
      await image.decode();
      const canvas = this.document.createElement('canvas');
      const scale = Math.min(1, 800 / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
      photo = canvas.toDataURL('image/png');
    } catch {
      /* The report still includes the equipment's current text details. */
    }
    const data = await createEquipmentPdf(product, rentals, {
      language: this.language.language(),
      translate: (text) => this.language.translate(text),
      font: await this.font,
      photo,
    });
    if (this.auth.requireAccount(['equipmentOwner']).id !== owner.id)
      throw new Error('The account changed. Please try again.');
    return { data, photoMissing: !photo };
  }
  async refresh(productId: string): Promise<string> {
    const { data } = await this.createReport(productId);
    return this.publish(productId, data);
  }

  private async upload(productId: string, bytes: Uint8Array, token: string): Promise<string> {
    const result = await firstValueFrom(
      this.http.post<{ url: string }>('/equipment-pdf-api', bytes.buffer, {
        headers: {
          'Content-Type': 'application/pdf',
          Authorization: `Bearer ${token}`,
          'X-Equipment-Product': productId,
        },
      }),
    );
    const url = new URL(result.url);
    if (
      url.protocol !== 'https:' ||
      url.hostname !== 'res.cloudinary.com' ||
      !url.pathname.includes('/raw/upload/fl_attachment/')
    )
      throw new Error('Cloudinary returned an invalid equipment PDF link.');
    return url.href;
  }

  async publish(productId: string, data: string): Promise<string> {
    await this.auth.ready;
    const owner = this.auth.requireAccount(['equipmentOwner']);
    await firstValueFrom(this.seller.getProduct(productId));
    const firebaseUid = this.auth.firebaseUser()?.uid;
    if (!firebaseUid || owner.firebaseUid !== firebaseUid)
      throw new Error('The account changed. Please try again.');
    if (!/^data:application\/pdf[^,]*;base64,/.test(data))
      throw new Error('Generate a valid equipment PDF first.');
    const binary = atob(data.slice(data.indexOf(',') + 1));
    if (!binary.startsWith('%PDF-') || binary.length > 5 * 1024 * 1024)
      throw new Error('The equipment PDF is invalid or too large.');
    this.auth.requireAccount(['equipmentOwner']);
    const token = await this.auth.getIdToken();
    if (!token) throw new Error('Sign in with your own verified account.');
    let url: string;
    try {
      url = await this.upload(
        productId,
        Uint8Array.from(binary, (char) => char.charCodeAt(0)),
        token,
      );
    } catch (error) {
      throw new Error(
        error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
          ? error.error.message
          : 'Could not upload the equipment PDF to Cloudinary. Check your connection and retry.',
      );
    }
    if (this.auth.requireAccount(['equipmentOwner']).id !== owner.id)
      throw new Error('The account changed. Please try again.');
    return url;
  }
}
