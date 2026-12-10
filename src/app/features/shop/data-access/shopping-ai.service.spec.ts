import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { AiService } from '@core/ai/ai.service';
import { AuthService } from '@core/auth/auth.service';
import { Product } from '../../marketplace/data-access/marketplace.models';
import {
  ShoppingAiService,
  parseShoppingPlan,
  parseQuoteAnalysis,
  shoppingTotal,
  saleCatalog,
} from './shopping-ai.service';

const chair = {
  id: 'chair',
  companyId: 'c1',
  name: 'Chair',
  category: 'seating',
  description: 'Chair',
  status: 'active',
  offerType: 'sale',
  stockVerified: true,
  quantity: 10,
  salePrice: 10,
  deliveryFee: 5,
} as Product;
const table = { ...chair, id: 'table', name: 'Table', salePrice: 20, deliveryFee: 8 } as Product;
const raw = {
  summary: 'اقتراح',
  picks: [{ productId: 'chair', quantity: 2, reason: 'مناسب' }],
  warnings: [],
};

describe('NVIDIA shopping output validation', () => {
  it('rejects invented, duplicate, fractional, negative and overstock recommendations', () => {
    for (const picks of [
      [{ productId: 'fake', quantity: 1 }],
      [{ productId: 'chair', quantity: 11 }],
      [{ productId: 'chair', quantity: 1.5 }],
      [{ productId: 'chair', quantity: 0 }],
      [{ productId: 'chair', quantity: -2 }],
      [
        { productId: 'chair', quantity: 1 },
        { productId: 'chair', quantity: 1 },
      ],
    ]) {
      expect(() => parseShoppingPlan({ ...raw, picks }, [chair], 1000)).toThrow();
    }
  });
  it('recomputes delivery once per company and rejects over-budget suggestions', () => {
    const picks = [
      { productId: 'chair', quantity: 2, reason: '' },
      { productId: 'table', quantity: 1, reason: '' },
    ];
    expect(shoppingTotal(picks, [chair, table])).toBe(48);
    expect(shoppingTotal(picks, [chair, { ...table, companyId: 'c2' }])).toBe(53);
    expect(() => parseShoppingPlan({ ...raw, picks }, [chair, table], 47)).toThrow('الميزانية');
    expect(parseShoppingPlan({ ...raw, picks }, [chair, table], 48).picks).toHaveLength(2);
  });
  it('replaces misleading model price and currency prose with catalog totals', () => {
    const result = parseShoppingPlan(
      { ...raw, summary: '50 EGP including delivery' },
      [{ ...chair, salePrice: 25, deliveryFee: 10 }],
      500,
    );
    expect(result.summary).toContain('60.00 JOD');
    expect(result.summary).not.toContain('EGP');
    expect(result.summary).not.toContain('50 ');
  });
  it('excludes unpublished, rent-only, unverified stock and invalid-priced products', () => {
    expect(
      saleCatalog([
        chair,
        { ...chair, id: 'draft', status: 'draft' },
        { ...chair, id: 'rent', offerType: 'rent' },
        { ...chair, id: 'unknown', stockVerified: false },
        { ...chair, id: 'bad', salePrice: NaN },
        { ...chair, id: 'empty', quantity: 0 },
      ]).map((p) => p.id),
    ).toEqual(['chair']);
  });
  it('accepts an honest no-match answer and rejects malformed responses', () => {
    expect(parseShoppingPlan({ ...raw, picks: [] }, [chair], 10).picks).toEqual([]);
    for (const input of [null, [], {}, { summary: 'hi', picks: 'bad' }])
      expect(() => parseShoppingPlan(input, [chair], 100)).toThrow();
  });
  it('drops unknown and duplicate quoted IDs without trusting model amounts', () => {
    const result = parseQuoteAnalysis(
      {
        summary: 'مراجعة',
        ranking: [{ id: 'q1', reason: 'شروط أوضح', total: 0 }, { id: 'q1' }, { id: 'other' }],
        risks: ['الدفع المسبق'],
        questions: ['هل يشمل النقل؟'],
      },
      [{ id: 'q1', supplier: 'A', total: 80, terms: 'Delivery included' }],
    );
    expect(result.ranking).toEqual([{ id: 'q1', reason: 'شروط أوضح' }]);
    expect(result.risks).toEqual(['الدفع المسبق']);
  });
});

describe('NVIDIA shop service integration', () => {
  let owner: string;
  const json = vi.fn();
  beforeEach(() => {
    owner = 'u1';
    json.mockReset();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { requireAccount: () => ({ id: owner }) } },
        { provide: AiService, useValue: { json } },
      ],
    });
  });
  it('uses the shared NVIDIA JSON service with public catalog fields, not profile data', async () => {
    json.mockResolvedValue({ data: raw });
    const result = await TestBed.inject(ShoppingAiService).suggest('كراسي', 100, [
      { ...chair, internalPhone: 'secret' } as Product,
    ]);
    expect(result.picks[0].productId).toBe('chair');
    const payload = JSON.parse(json.mock.calls[0][1]);
    expect(payload.catalog[0]).toMatchObject({ id: 'chair', price: 10, available: 10 });
    expect(JSON.stringify(payload)).not.toContain('secret');
    expect(JSON.stringify(payload)).not.toContain('u1');
  });
  it('discards the response if the account changes during processing', async () => {
    json.mockImplementation(async () => {
      owner = 'u2';
      return { data: raw };
    });
    await expect(TestBed.inject(ShoppingAiService).suggest('chair', 100, [chair])).rejects.toThrow(
      'تغيّر الحساب',
    );
  });
  it('passes only selected quote fields without messages or personal metadata', async () => {
    json.mockResolvedValue({
      data: { summary: 'مراجعة', ranking: [{ id: 'q1', reason: 'value' }] },
    });
    const result = await TestBed.inject(ShoppingAiService).analyze('شروط إلغاء', [
      {
        id: 'q1',
        supplier: 'Vendor',
        total: 50,
        terms: 'Delivery included',
        messages: 'private',
      } as never,
    ]);
    expect(result.ranking[0].id).toBe('q1');
    const payload = json.mock.calls[0][1];
    expect(payload).not.toContain('private');
    expect(payload).not.toContain('messages');
  });
  it('rejects invalid requests and prices without calling NVIDIA', async () => {
    const service = TestBed.inject(ShoppingAiService);
    await expect(service.suggest('', 100, [chair])).rejects.toThrow();
    await expect(service.suggest('chairs', -1, [chair])).rejects.toThrow();
    await expect(service.analyze('', [])).rejects.toThrow();
    await expect(
      service.analyze('', [{ id: 'q', supplier: 'A', terms: '', total: NaN }]),
    ).rejects.toThrow();
    expect(json).not.toHaveBeenCalled();
  });
});
