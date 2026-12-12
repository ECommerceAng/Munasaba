import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, Injector, signal } from '@angular/core';
import { catchError, from, map, Observable, of, switchMap, throwError, firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { AuthService } from '@core/auth/auth.service';
import { CompaniesApiService } from '@core/api/companies-api.service';
import { ProductStockService } from '@core/api/product-stock.service';
import { compactProductForApi } from './product-photo';
import {
  hasProductName,
  hasWholeProductQuantities,
  newestProducts,
  normalizeProductQuantities,
  Product,
} from '../../marketplace/data-access/marketplace.models';
import { EquipmentPdfStorageService } from '../../ai/data-access/equipment-pdf-storage.service';
import { trackingFor } from '../../ai/data-access/equipment-ai.models';

@Injectable({ providedIn: 'root' })
export class SellerProductService {
  readonly pdfWarning = signal('');
  private injector = inject(Injector);
  private readonly url = environment.apiUrls.products;
  private auth = inject(AuthService);
  private companies = inject(CompaniesApiService);
  private stock = inject(ProductStockService);
  constructor(private http: HttpClient) {}
  async ownedCompany() {
    await this.auth.ready;
    const user = this.auth.requireAccount(['equipmentOwner']);
    const company = await firstValueFrom(this.companies.getByOwner(user.id));
    if (!company || company.status !== 'approved')
      throw new Error('An approved company is required.');
    return company;
  }
  getProducts(): Observable<Product[]> {
    return from(this.ownedCompany()).pipe(
      switchMap((company) =>
        this.http.get<Product[]>(this.url, { params: { companyId: company.id } }).pipe(
          switchMap((products) =>
            this.stock.view(products.filter((p) => p.companyId === company.id)),
          ),
          map(newestProducts),
        ),
      ),
    );
  }
  getProduct(id: string): Observable<Product> {
    return this.getProducts().pipe(
      map((products) => {
        const product = products.find((p) => p.id === id);
        if (!product) throw new Error('This product does not belong to your company.');
        return product;
      }),
    );
  }
  private async save(product: Product, id?: string, refreshReport = true): Promise<Product> {
    this.pdfWarning.set('');
    const company = await this.ownedCompany();
    if (!hasProductName(product) || !hasWholeProductQuantities(product))
      throw new Error('Use a product name and whole quantities.');
    if (
      !['sale', 'rent'].includes(product.offerType) ||
      !product.categoryId ||
      !product.description?.trim()
    )
      throw new Error('Complete product details.');
    if (
      !['active', 'draft'].includes(product.status || '') ||
      [product.deliveryFee, product.securityDeposit, product.weeklyRentalPrice].some(
        (v) => !Number.isFinite(Number(v || 0)) || Number(v || 0) < 0,
      )
    )
      throw new Error('Check publication status and prices.');
    const price = product.offerType === 'sale' ? product.salePrice : product.dailyRentalPrice;
    if (!Number.isFinite(Number(price)) || Number(price) <= 0)
      throw new Error('The selling or daily rental price must be greater than zero.');
    if (id) {
      const latest = await firstValueFrom(this.getProduct(id));
      const previousTracking = trackingFor(latest);
      if (refreshReport && previousTracking?.reportUrl) {
        const specifications =
          typeof product.specifications === 'object' && product.specifications
            ? product.specifications
            : { details: product.specifications || '' };
        product = {
          ...product,
          specifications: {
            ...specifications,
            _inventoryTracking: {
              ...trackingFor(product),
              reportUrl: previousTracking.reportUrl,
              reportLinkedAt: previousTracking.reportLinkedAt,
            },
          },
        };
      }
      if (
        latest.reservedQuantity !== product.reservedQuantity ||
        latest.soldQuantity !== product.soldQuantity ||
        latest.rentedQuantity !== product.rentedQuantity
      )
        throw new Error('Stock changed. Reload the product before saving.');
      if (latest.offerType !== product.offerType) {
        const rentals = await firstValueFrom(
          this.http.get<{ rentalStatus: string; items: { productId: string }[] }[]>(
            environment.apiUrls.rentals,
          ),
        );
        if (
          rentals.some(
            (r) =>
              ['pending', 'approved', 'delivered'].includes(r.rentalStatus) &&
              r.items?.some((i) => i.productId === id),
          )
        )
          throw new Error('Finish active rentals before changing the offer type.');
      }
      if (latest.status === 'suspended')
        throw new Error('A suspended product needs moderation before it can be changed.');
      if (
        latest.offerType !== product.offerType &&
        (latest.reservedQuantity || latest.rentedQuantity)
      )
        throw new Error('Finish active transactions before changing the offer type.');
    }
    if (!id && product.clientRequestId) {
      const matches = await firstValueFrom(
        this.http
          .get<Product[]>(this.url, {
            params: { companyId: company.id, clientRequestId: product.clientRequestId },
          })
          .pipe(
            // MockAPI returns 404 when a filtered collection has no matching record.
            catchError((error: HttpErrorResponse) =>
              error.status === 404 ? of([] as Product[]) : throwError(() => error),
            ),
          ),
      );
      const previous = matches.find(
        (p) => p.clientRequestId === product.clientRequestId && p.companyId === company.id,
      );
      if (previous) return normalizeProductQuantities(previous);
    }
    const { reservedQuantity, stockVerified, ...payload } = await compactProductForApi(product);
    const saved = await firstValueFrom(
      id
        ? this.http.put<Product>(`${this.url}/${id}`, {
            ...payload,
            companyId: company.id,
            company: company.name,
          })
        : this.http.post<Product>(this.url, {
            ...payload,
            companyId: company.id,
            company: company.name,
            createdAt: new Date().toISOString(),
          }),
    );
    const result = normalizeProductQuantities({
      ...saved,
      reservedQuantity: product.reservedQuantity || 0,
    });
    if (id && refreshReport) await this.refreshEquipmentPdf(result);
    return result;
  }
  async refreshEquipmentPdf(product: Product): Promise<void> {
    this.pdfWarning.set('');
    if (
      !product.id ||
      !product.specifications ||
      typeof product.specifications !== 'object' ||
      !trackingFor(product).reportUrl
    )
      return;
    try {
      // Resolve after product saving; the report service reuses this service's owned reads.
      await this.injector.get(EquipmentPdfStorageService).refresh(product.id);
    } catch {
      this.pdfWarning.set(
        'Equipment changes were saved, but the PDF could not be updated. Use Refresh equipment PDF in Equipment tracking to retry. Your QR has not changed.',
      );
    }
  }
  addProduct(product: Product): Observable<Product> {
    return from(this.save(product));
  }
  updateProduct(id: string, product: Product, refreshReport = true): Observable<Product> {
    return from(this.save(product, id, refreshReport));
  }
  deleteProduct(id: string): Observable<void> {
    // Archive instead of deleting records referenced by orders and rental history.
    return this.getProduct(id).pipe(
      switchMap((product) =>
        product.status === 'suspended'
          ? throwError(() => new Error('Suspended products require moderation.'))
          : this.http.put<void>(`${this.url}/${id}`, { status: 'draft' }),
      ),
    );
  }
}
