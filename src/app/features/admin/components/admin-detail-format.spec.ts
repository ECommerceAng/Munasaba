import { formatAdminDetail } from './admin-detail-format';

describe('Admin detail formatting', () => {
  it('replaces empty objects and missing specifications with a readable placeholder', () => {
    expect(formatAdminDetail({})).toBe('Not provided');
    expect(formatAdminDetail('{}')).toBe('Not provided');
    expect(formatAdminDetail(null)).toBe('Not provided');
  });
  it('labels structured locations and packages without displaying raw JSON', () => {
    expect(formatAdminDetail({ city: 'Amman', address: '', serviceArea: ['Amman', 'Irbid'] })).toBe('City: Amman\nService Area: Amman · Irbid');
    expect(formatAdminDetail([{ name: 'Standard', price: 180, pricingType: 'fixed' }])).toBe('1. Name: Standard\nPrice: 180\nPricing Type: fixed');
  });
  it('preserves zero, false, and nested policy values', () => {
    expect(formatAdminDetail({ deliveryFee: 0, accepted: false, terms: { cancellationPolicy: 'Contact provider' } })).toBe('Delivery Fee: 0\nAccepted: No\nTerms: Cancellation Policy: Contact provider');
  });
  it('handles malformed source strings and avoids treating markup as HTML', () => {
    expect(formatAdminDetail('Invalid faker method - random.word')).toBe('Not provided');
    expect(formatAdminDetail('<script>test</script>')).toBe('<script>test</script>');
    expect(formatAdminDetail('{not json}')).toBe('{not json}');
  });
});
