import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, catchError, of, throwError } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { CompaniesApiService } from './companies-api.service';
import { ProductRfq } from '../models/rfq.model';
import { Product } from '../../features/marketplace/data-access/marketplace.models';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class RfqsApiService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private companies = inject(CompaniesApiService);
  private url = environment.apiUrls.rfqs;
  private userId(seller = false) {
    return this.auth.requireAccount(seller ? ['equipmentOwner'] : ['customer']).id;
  }
  async mine(seller: boolean): Promise<ProductRfq[]> {
    await this.auth.ready;
    const userId = this.userId(seller);
    const company = seller ? await firstValueFrom(this.companies.getByOwner(userId)) : null;
    if (seller && company?.status !== 'approved')
      throw new Error('An approved company is required.');
    return (
      await firstValueFrom(
        this.http
          .get<ProductRfq[]>(this.url, { params: seller ? { companyId: company!.id } : { userId } })
          .pipe(
            catchError((error: HttpErrorResponse) =>
              error.status === 404 ? of([]) : throwError(() => error),
            ),
          ),
      )
    )
      .filter((r) => r.productId && (seller ? r.companyId === company!.id : r.userId === userId))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }
  async request(productId: string, quantity: number, requirements: string, eventId: string | null) {
    const userId = this.userId();
    if (!Number.isSafeInteger(quantity) || quantity < 1 || !requirements.trim())
      throw new Error('Enter a whole quantity and your requirements.');
    const product = await firstValueFrom(
      this.http.get<Product>(`${environment.apiUrls.products}/${encodeURIComponent(productId)}`),
    );
    if (product.status !== 'active' || product.offerType !== 'sale' || !product.companyId)
      throw new Error('Choose a published sale product.');
    const company = await firstValueFrom(this.companies.getById(product.companyId));
    if (company?.status !== 'approved') throw new Error('This company is unavailable.');
    if (eventId) {
      const event = await firstValueFrom(
        this.http.get<{ userId: string }>(
          `${environment.api.eventPlanning}/events/${encodeURIComponent(eventId)}`,
        ),
      );
      if (event.userId !== userId) throw new Error('Select your own event.');
    }
    return firstValueFrom(
      this.http.post<ProductRfq>(this.url, {
        userId,
        companyId: company.id,
        productId,
        productName: product.name,
        quantity,
        requirements: requirements.trim(),
        eventId,
        status: 'pending',
        createdAt: new Date().toISOString(),
      }),
    );
  }
  async quote(id: string, quote: NonNullable<ProductRfq['quote']>) {
    const current = (await this.mine(true)).find((r) => r.id === id);
    if (
      !current ||
      !['pending', 'quoted'].includes(current.status) ||
      !Number.isFinite(quote.unitPrice) ||
      quote.unitPrice <= 0 ||
      !Number.isFinite(quote.deliveryFee) ||
      quote.deliveryFee < 0 ||
      quote.expiresOn < new Date().toLocaleDateString('en-CA')
    )
      throw new Error('Enter a valid quote and expiry date.');
    return firstValueFrom(
      this.http.put<ProductRfq>(`${this.url}/${id}`, { status: 'quoted', quote }),
    );
  }
  async close(id: string, seller: boolean) {
    const current = (await this.mine(seller)).find((r) => r.id === id);
    if (!current || !['pending', 'quoted'].includes(current.status))
      throw new Error('This request cannot be closed.');
    return firstValueFrom(
      this.http.put<ProductRfq>(`${this.url}/${id}`, { status: seller ? 'rejected' : 'cancelled' }),
    );
  }
  async accepted(id: string) {
    const current = (await this.mine(false)).find((r) => r.id === id);
    if (!current || !['quoted', 'accepted'].includes(current.status))
      throw new Error('This quote is unavailable.');
    return firstValueFrom(this.http.put<ProductRfq>(`${this.url}/${id}`, { status: 'accepted' }));
  }
}
