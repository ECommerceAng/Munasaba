import { AnalyzerDoc, analyzerInput, costSummary, parseQuoteAnalysis, rfqOfferDocs } from './quote-analyzer';
import { Rfq } from '../../shop/data-access/shop-models';

const today = '2026-12-12';
const docs: AnalyzerDoc[] = [
  { id: 'a', kind: 'rfq-offer', title: 'A', supplier: 'X', text: 'Setup 50 JOD. Delivery 20.', knownCosts: [{ label: 'Offer total', amount: 1000 }], budget: 1040, expiresOn: '2026-12-30' },
  { id: 'b', kind: 'pasted', title: 'B', supplier: 'Y', text: 'Hall 800 JOD', knownCosts: [], image: 'data:image/png;base64,xx' },
];

describe('quote analyzer', () => {
  it('keeps only valid parts for the documents that were sent', () => {
    const result = parseQuoteAnalysis(
      {
        documents: [
          { id: 'a', summary: 'ok', extraCosts: [{ item: 'Setup', amount: '50 JOD', hidden: true }, { item: 'Total again', amount: 1000 }, { label: 'Overtime', amount: null }], terms: [{ term: 'No refund', risk: 'high' }, { term: 'x', risk: 'weird' }], missing: ['Cancellation'] },
          { id: 'zzz', summary: 'invented' },
          { id: 'a', summary: 'duplicate' },
        ],
        ranking: [{ id: 'b', reason: 'cheaper' }, { id: 'nope' }, { id: 'a', reason: 'risky' }, { id: 'b' }],
        recommendation: 'Pick B',
      },
      docs,
    );
    expect(result.documents.map((d) => d.id)).toEqual(['a']);
    expect(result.documents[0].extraCosts).toEqual([
      { item: 'Setup', amount: 50, hidden: true, note: '' },
      { item: 'Overtime', amount: null, hidden: false, note: '' },
    ]);
    expect(result.documents[0].terms.map((t) => t.risk)).toEqual(['high', 'medium']);
    expect(result.ranking.map((r) => r.id)).toEqual(['b', 'a']);
  });

  it('does the money math and warnings in code', () => {
    const analysis = parseQuoteAnalysis({ documents: [{ id: 'a', extraCosts: [{ item: 'Setup', amount: 50 }], terms: [{ term: 't', risk: 'high' }] }] }, docs).documents[0];
    const cost = costSummary(docs[0], analysis, today);
    expect(cost).toMatchObject({ known: 1000, extra: 50, total: 1050, unpriced: 0 });
    expect(cost.flags).toEqual(['10 JOD over the 1040 JOD budget', 'Has high-risk terms']);
    expect(costSummary({ ...docs[0], expiresOn: '2026-01-01', budget: undefined }, undefined, today).flags).toEqual(['Offer expired on 2026-01-01']);
  });

  it('never sends images inside the JSON and builds one document per offer', () => {
    expect(analyzerInput(docs)).not.toContain('base64');
    const rfq = { title: 'Wedding', requirements: [{ name: 'Tent', quantity: 2 }], eventDate: '2027-01-01', location: 'Amman', budget: 0, deadline: '2026-12-20',
      offers: [{ id: 'o1', companyId: 'c1', totalPrice: 500, terms: 'Cash', messages: [], status: 'submitted' }] } as unknown as Rfq;
    expect(rfqOfferDocs(rfq, () => 'Tents Co')).toEqual([
      expect.objectContaining({ id: 'offer-o1', supplier: 'Tents Co', knownCosts: [{ label: 'Offer total', amount: 500 }], budget: undefined }),
    ]);
  });
});
