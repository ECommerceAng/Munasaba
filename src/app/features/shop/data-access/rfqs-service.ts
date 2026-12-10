import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';
import { Rfq, RfqOffer } from './shop-models';
import { ShopSession } from './shop-session';
import { shopConfig } from './shop-config';

export function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(value);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function today(): string {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

@Injectable({ providedIn: 'root' })
export class RfqsService {
  constructor(
    private readonly http: HttpClient,
    private readonly session: ShopSession,
  ) {}

  async getRequests(supplierMode: boolean): Promise<Rfq[]> {
    if (supplierMode) {
      const company = await this.session.getSellerCompany();
      const requests = await this.session.readList<Rfq>(shopConfig.rfqsUrl);
      return requests.filter((request) => Array.isArray(request.invitedCompanyIds) && Array.isArray(request.offers) && request.invitedCompanyIds.includes(company.id));
    }
    const user = await this.session.getUser();
    return (await this.session.readList<Rfq>(shopConfig.rfqsUrl, { userId: user.id })).filter(r=>r.userId===user.id&&Array.isArray(r.invitedCompanyIds)&&Array.isArray(r.offers));
  }

  async getById(id: string): Promise<Rfq> {
    const user=await this.session.getUser();
    const request=await firstValueFrom(this.http.get<Rfq>(`${shopConfig.rfqsUrl}/${encodeURIComponent(id)}`).pipe(timeout(15000)));
    if(!Array.isArray(request.invitedCompanyIds)||!Array.isArray(request.offers))throw new Error('This quotation request is unavailable.');
    if(user.role==='customer'){if(request.userId!==user.id)throw new Error('This request does not belong to your account.');}
    else{const company=await this.session.getSellerCompany();if(!request.invitedCompanyIds.includes(company.id))throw new Error('This request is not addressed to your company.');}
    return request;
  }

  async createRequest(request: Omit<Rfq, 'id'>): Promise<Rfq> {
    const user = await this.session.getUser();
    if (user.role !== 'customer') throw new Error('إنشاء طلب العروض متاح لحساب العميل فقط.');
    if (
      !request.title.trim() ||
      !request.description.trim() ||
      !request.location.trim() ||
      !request.eventType.trim()
    ) {
      throw new Error('أكمل عنوان الطلب والوصف ونوع الفعالية والموقع.');
    }
    if (
      !validDate(request.eventDate) ||
      !validDate(request.deadline) ||
      request.deadline < today() ||
      request.eventDate < request.deadline
    ) {
      throw new Error('اختر مواعيد صحيحة، وآخر موعد للعروض يجب أن يسبق الفعالية.');
    }
    if (!Number.isFinite(request.budget) || request.budget < 0) {
      throw new Error('أدخل ميزانية صالحة.');
    }
    if (
      request.requirements.length === 0 ||
      request.requirements.some(
        (item) => !item.name.trim() || !Number.isInteger(item.quantity) || item.quantity < 1,
      )
    ) {
      throw new Error('أضف احتياجًا واحدًا على الأقل بكمية صحيحة.');
    }
    const companies = await this.session.getCompanies();
    if (
      request.invitedCompanyIds.length === 0 ||
      request.invitedCompanyIds.some((id) => !companies.some((company) => company.id === id))
    ) {
      throw new Error('اختر شركة معتمدة واحدة على الأقل.');
    }
    const body = {
      ...request,
      userId: user.id,
      status: 'open',
      offers: [],
      selectedOfferId: null,
      createdAt: new Date().toISOString(),
    };
    return firstValueFrom(this.http.post<Rfq>(shopConfig.rfqsUrl, body).pipe(timeout(15000)));
  }

  private save(id: string, changes: Partial<Rfq>): Promise<Rfq> {
    return firstValueFrom(
      this.http
        .put<Rfq>(`${shopConfig.rfqsUrl}/${encodeURIComponent(id)}`, changes)
        .pipe(timeout(15000)),
    );
  }

  async submitOffer(requestId: string, totalPrice: number, terms: string): Promise<Rfq> {
    const company = await this.session.getSellerCompany();
    const request = await this.getById(requestId);
    if (
      request.status !== 'open' ||
      request.deadline < today() ||
      !request.invitedCompanyIds.includes(company.id)
    ) {
      throw new Error('الطلب مغلق أو انتهى موعده أو غير موجّه لشركتك.');
    }
    if (!Number.isFinite(totalPrice) || totalPrice <= 0 || !terms.trim()) {
      throw new Error('أدخل سعرًا موجبًا وشروط العرض.');
    }
    const offers = request.offers.map((offer) => ({ ...offer }));
    const existing = offers.find((offer) => offer.companyId === company.id);
    if (existing) {
      existing.totalPrice = totalPrice;
      existing.terms = terms.trim();
    } else {
      offers.push({
        id: crypto.randomUUID(),
        companyId: company.id,
        totalPrice,
        terms: terms.trim(),
        messages: [],
        status: 'submitted',
      });
    }
    return this.save(request.id, { offers });
  }

  async sendMessage(
    requestId: string,
    offerId: string,
    text: string,
    supplierMode: boolean,
  ): Promise<Rfq> {
    if (!text.trim()) {
      throw new Error('اكتب رسالة التفاوض.');
    }
    const request = await this.getById(requestId);
    if (request.status !== 'open') {
      throw new Error('التفاوض متاح للطلبات المفتوحة فقط.');
    }
    const offer = request.offers.find((offer) => offer.id === offerId);
    if (!offer) {
      throw new Error('العرض غير موجود.');
    }
    let senderId: string;
    if (supplierMode) {
      const company = await this.session.getSellerCompany();
      if (offer.companyId !== company.id || !request.invitedCompanyIds.includes(company.id)) {
        throw new Error('هذا العرض يتبع شركة أخرى.');
      }
      senderId = company.ownerId;
    } else {
      const user = await this.session.getUser();
      if (user.id !== request.userId) {
        throw new Error('الطلب يتبع مستخدمًا آخر.');
      }
      senderId = user.id;
    }
    offer.messages = [
      ...(offer.messages || []),
      {
        id: crypto.randomUUID(),
        senderId,
        senderRole: supplierMode ? 'supplier' : 'customer',
        text: text.trim(),
        createdAt: new Date().toISOString(),
      },
    ];
    return this.save(request.id, { offers: request.offers });
  }

  async selectOffer(requestId: string, offerId: string): Promise<Rfq> {
    const [user, request] = await Promise.all([this.session.getUser(), this.getById(requestId)]);
    if (request.userId !== user.id || request.status !== 'open') {
      throw new Error('اختيار العرض متاح لصاحب الطلب المفتوح.');
    }
    if (!request.offers.some((offer) => offer.id === offerId && offer.status === 'submitted' && Number.isFinite(offer.totalPrice) && offer.totalPrice > 0)) {
      throw new Error('العرض غير موجود.');
    }
    const offers = request.offers.map((offer): RfqOffer => {
      let status = 'rejected';
      if (offer.id === offerId) {
        status = 'accepted';
      }
      return { ...offer, status };
    });
    return this.save(request.id, { offers, selectedOfferId: offerId, status: 'selected' });
  }

  async cancelRequest(requestId: string): Promise<Rfq> {
    const [user, request] = await Promise.all([this.session.getUser(), this.getById(requestId)]);
    if (request.userId !== user.id || request.status !== 'open') {
      throw new Error('يمكن إلغاء طلبك المفتوح فقط.');
    }
    return this.save(request.id, { status: 'cancelled' });
  }
}
