import { newestFirst } from '@core/models/newest-first';
import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { shopConfig } from './shop-config';
import { ShopCompany, ShopProduct, ShopUser } from './shop-models';

@Injectable({ providedIn: 'root' })
export class ShopSession {
  readonly previewMode: boolean = shopConfig.previewMode;

  constructor(
    private readonly http: HttpClient,
    private readonly auth: AuthService,
  ) {}

  async readList<T>(url: string, params: Record<string, string> = {}): Promise<T[]> {
    try {
      return newestFirst(await firstValueFrom(this.http.get<T[]>(url, { params }).pipe(timeout(15000))));
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) {
        return [];
      }
      throw error;
    }
  }

  async getUser(): Promise<ShopUser> {
    let users: ShopUser[];
    if (this.previewMode) {
      const user = await firstValueFrom(
        this.http
          .get<ShopUser>(`${shopConfig.usersUrl}/${shopConfig.previewUserId}`)
          .pipe(timeout(15000)),
      );
      users = [user];
    } else {
      await this.auth.ready;
      const firebaseUser = this.auth.firebaseUser();
      if (!firebaseUser) {
        throw new Error('سجّل الدخول أولًا لاستخدام حسابك.');
      }
      users = (
        await this.readList<ShopUser>(shopConfig.usersUrl, { firebaseUid: firebaseUser.uid })
      ).filter((user) => user.firebaseUid === firebaseUser.uid);
    }

    const user = users[0];
    if (users.length !== 1 || !user || !['active','approved'].includes(user.status)) {
      throw new Error('ملف المستخدم غير موجود أو الحساب غير مفعّل.');
    }
    if (!Array.isArray(user.cart)) {
      throw new Error('صيغة السلة في users.cart غير صحيحة.');
    }
    return user;
  }

  async getCompanies(): Promise<ShopCompany[]> {
    const companies = await this.readList<ShopCompany>(shopConfig.companiesUrl, {
      status: 'approved',
    });
    return companies.filter((company) => company.status === 'approved');
  }

  async getSellerCompany(): Promise<ShopCompany> {
    const companies = await this.getCompanies();
    if (this.previewMode) {
      const company = companies.find((company) => company.id === shopConfig.previewCompanyId);
      if (!company) {
        throw new Error('الشركة التجريبية غير موجودة.');
      }
      return company;
    }
    const user = await this.getUser();
    if (user.role !== 'equipmentOwner' && user.role !== 'serviceProvider') {
      throw new Error('هذه الصفحة مخصصة لحساب الشركة.');
    }
    const company = companies.find((company) => company.ownerId === user.id);
    if (!company) {
      throw new Error('لا توجد شركة معتمدة مرتبطة بحسابك.');
    }
    return company;
  }

  async getProducts(): Promise<ShopProduct[]> {
    const records = await this.readList<Record<string, unknown>>(shopConfig.productsUrl);
    const companies = await this.getCompanies();
    const products: ShopProduct[] = [];

    for (const record of records) {
      const salePrice = Number(record['salePrice']);
      const totalQuantity = Number(record['totalQuantity']);
      const soldQuantity = Number(record['soldQuantity']);
      const deliveryFee = Number(record['deliveryFee']);
      const companyId = String(record['companyId']);
      if (
        record['status'] !== 'active' ||
        (record['offerType'] !== 'sale' && record['offerType'] !== 'both')
      ) {
        continue;
      }
      if (
        !Number.isFinite(salePrice) ||
        salePrice < 0 ||
        !Number.isFinite(deliveryFee) ||
        deliveryFee < 0
      ) {
        continue;
      }
      if (record['salePrice'] === null || record['salePrice'] === '') {
        continue;
      }
      if (
        !Number.isInteger(totalQuantity) ||
        !Number.isInteger(soldQuantity) ||
        totalQuantity < soldQuantity ||
        soldQuantity < 0
      ) {
        continue;
      }
      if (!companies.some((company) => company.id === companyId)) {
        continue;
      }
      products.push({
        id: String(record['id']),
        companyId,
        name: String(record['name']),
        description: String(record['description'] || ''),
        salePrice,
        totalQuantity,
        soldQuantity,
        deliveryFee,
        offerType: String(record['offerType']),
        status: String(record['status']),
        tags: Array.isArray(record['tags'])
          ? record['tags'].filter((tag): tag is string => typeof tag === 'string')
          : [],
      });
    }
    return products;
  }
}
