import { TestBed } from '@angular/core/testing';
import { ChangeDetectorRef } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '@core/auth/auth.service';
import { ShopSession } from './shop-session';
import { RfqsService, today } from './rfqs-service';
import { Rfq, ShopUser } from './shop-models';
import { Rfqs } from '../pages/rfqs/rfqs';

const draft = (): Omit<Rfq, 'id'> => ({
  userId: 'forged',
  title: 'Chairs for wedding',
  description: '100 chairs',
  location: 'Amman',
  eventType: 'wedding',
  requirements: [{ name: 'chair', quantity: 100 }],
  budget: 500,
  eventDate: '2099-12-30',
  deadline: '2099-12-01',
  invitedCompanyIds: ['c1', 'c2'],
  offers: [],
  selectedOfferId: null,
  status: 'open',
  createdAt: '',
  eventId: null,
});
let user: ShopUser;
let request: Rfq;
let store: Rfq[];
const http = { get: vi.fn(), post: vi.fn(), put: vi.fn() };
const companies = [
  {
    id: 'c1',
    ownerId: 'seller1',
    name: 'First',
    status: 'approved',
    businessType: 'equipmentOwner',
  },
  {
    id: 'c2',
    ownerId: 'seller2',
    name: 'Second',
    status: 'approved',
    businessType: 'equipmentOwner',
  },
];
const session = {
  getUser: vi.fn(),
  getCompanies: vi.fn(),
  getSellerCompany: vi.fn(),
  readList: vi.fn(),
};
function setup() {
  vi.resetAllMocks();
  user = {
    id: 'buyer',
    firebaseUid: 'firebase-buyer',
    fullName: 'Buyer',
    role: 'customer',
    status: 'active',
    cart: [],
    addresses: [],
  };
  request = { ...draft(), id: 'r1', userId: 'buyer', createdAt: today(), offers: [] };
  store = [request];
  session.getUser.mockImplementation(async () => user);
  session.getCompanies.mockResolvedValue(companies);
  session.getSellerCompany.mockImplementation(async () => {
    const c = companies.find((c) => c.ownerId === user.id);
    if (!c) throw new Error('No own company');
    return c;
  });
  session.readList.mockImplementation(async () => store);
  http.get.mockImplementation(() => of(structuredClone(request)));
  http.post.mockImplementation((_url, body) => {
    request = { ...body, id: 'new' };
    store = [request];
    return of(structuredClone(request));
  });
  http.put.mockImplementation((_url, changes) => {
    request = { ...request, ...changes };
    store = [request];
    return of(structuredClone(request));
  });
}

describe('Multi-vendor RFQ cycle', () => {
  let service: RfqsService;
  beforeEach(() => {
    setup();
    service = new RfqsService(http as unknown as HttpClient, session as unknown as ShopSession);
  });
  it('creates a request for the current owner, not a caller-supplied user ID', async () => {
    const saved = await service.createRequest(draft());
    expect(saved.userId).toBe('buyer');
    expect(saved.offers).toEqual([]);
    expect(saved.status).toBe('open');
  });
  it('supports two invited vendors, negotiation and explicit owner selection', async () => {
    user = { ...user, id: 'seller1', role: 'equipmentOwner' };
    await service.submitOffer('r1', 400, 'Delivery included');
    user = { ...user, id: 'seller2' };
    await service.submitOffer('r1', 450, 'Delivery and setup');
    expect(request.offers).toHaveLength(2);
    const first = request.offers.find((o) => o.companyId === 'c1')!;
    user = { ...user, id: 'buyer', role: 'customer' };
    await service.sendMessage('r1', first.id, 'Please clarify cancellation', false);
    expect(request.offers[0].messages[0].senderId).toBe('buyer');
    await service.selectOffer('r1', first.id);
    expect(request.selectedOfferId).toBe(first.id);
    expect(request.status).toBe('selected');
    expect(request.offers.map((o) => o.status).sort()).toEqual(['accepted', 'rejected']);
    await expect(service.sendMessage('r1', first.id, 'later', false)).rejects.toThrow();
  });
  it('rejects cross-account reads, foreign vendor messages and invalid offers', async () => {
    user = { ...user, id: 'seller1', role: 'equipmentOwner' };
    await service.submitOffer('r1', 400, 'Terms');
    const offerId = request.offers[0].id;
    user = { ...user, id: 'seller2' };
    await expect(service.sendMessage('r1', offerId, 'foreign', true)).rejects.toThrow();
    user = { ...user, id: 'other-customer', role: 'customer' };
    await expect(service.getById('r1')).rejects.toThrow();
    user = { ...user, id: 'buyer' };
    request.offers[0].totalPrice = -1;
    await expect(service.selectOffer('r1', offerId)).rejects.toThrow();
  });
  it('prevents supplier-created customer requests and expired bids', async () => {
    user = { ...user, id: 'seller1', role: 'equipmentOwner' };
    await expect(service.createRequest(draft())).rejects.toThrow();
    request.deadline = '2000-01-01';
    await expect(service.submitOffer('r1', 100, 'terms')).rejects.toThrow();
    expect(http.put).not.toHaveBeenCalled();
  });
});

describe('RFQ page data and AI visibility', () => {
  beforeEach(() => {
    setup();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthService,
          useValue: { ready: Promise.resolve(), isSupplier: () => user.role !== 'customer' },
        },
      ],
    });
  });
  it('actually publishes loaded requests and companies and restricts vendor AI input to its own bid', async () => {
    request.offers = [
      { id: 'a', companyId: 'c1', totalPrice: 10, terms: 'own', status: 'submitted', messages: [] },
      {
        id: 'b',
        companyId: 'c2',
        totalPrice: 20,
        terms: 'other company private offer',
        status: 'submitted',
        messages: [],
      },
    ];
    const service = { getRequests: vi.fn(async () => [request]) };
    const page = TestBed.runInInjectionContext(
      () =>
        new Rfqs(
          service as never,
          session as never,
          { markForCheck: vi.fn() } as unknown as ChangeDetectorRef,
        ),
    );
    await page.load();
    expect(page.requests()).toHaveLength(1);
    expect(page.companies()).toHaveLength(2);
    expect(page.analysisOffers()).toHaveLength(2);
    user = { ...user, id: 'seller1', role: 'equipmentOwner' };
    await page.load();
    expect(page.analysisOffers().map((o) => o.id)).toEqual(['a']);
    expect(JSON.stringify(page.analysisOffers())).not.toContain('private');
  });
});
