import { Product } from '../../marketplace/data-access/marketplace.models';
import { DesignItem, designMatches, parseDesign } from './event-designer';

describe('designMatches', () => {
  const product = (id: string, name: string, categoryId = 'c1') =>
    ({ id, name, categoryId, category: '', description: '', quantity: 10 }) as unknown as Product;
  const item: DesignItem = {
    area: 'tables',
    name: 'Round banquet table',
    quantity: 6,
    placement: '',
    categoryId: 'c1',
    keywords: ['round table', 'طاولة دائرية'],
  };

  it('matches single words from phrases and ignores same-category products without a word match', () => {
    const found = designMatches(item, [
      product('1', 'Gorgeous Aluminum Table'),
      product('2', 'Luxurious Wooden Pants'),
    ]);
    expect(found.map((p) => p.id)).toEqual(['1']);
  });

  it('needs a word of the equipment kind, not any shared word', () => {
    const chairs = designMatches(
      { ...item, area: 'chairs', name: 'Gold chiavari chair', keywords: ['gold'] },
      [product('1', 'Licensed Gold Ball'), product('2', 'Event Chair')],
    );
    expect(chairs.map((p) => p.id)).toEqual(['2']);
    const lights = designMatches(
      { ...item, area: 'lighting', name: 'LED backdrop light', keywords: ['led'] },
      [product('1', 'Recycled Plastic Cheese'), product('2', 'LED Par Light')],
    );
    expect(lights.map((p) => p.id)).toEqual(['2']);
  });
});

describe('parseDesign', () => {
  const chair = {
    area: 'chairs',
    name: 'Chair',
    quantity: 150,
    placement: 'rows',
    categoryId: 'c1',
    keywords: ['chair', 'كرسي'],
  };

  it('keeps valid items and drops unknown areas, bad quantities and unknown categories', () => {
    const d = parseDesign(
      {
        summary: 'ok',
        seating: 'theater',
        zones: [{ name: 'Stage', placement: 'front' }, { placement: 'no name' }, 'junk'],
        items: [
          chair,
          { ...chair, area: 'weapons' },
          { ...chair, quantity: -3 },
          { ...chair, quantity: 2.5 },
          { ...chair, name: '' },
          { ...chair, categoryId: 'hacked' },
        ],
        tips: ['Rent chairs', 7, ''],
      },
      ['c1'],
    );
    expect(d.items.length).toBe(2);
    expect(d.items[0].categoryId).toBe('c1');
    expect(d.items[1].categoryId).toBeNull();
    expect(d.zones).toEqual([{ name: 'Stage', placement: 'front' }]);
    expect(d.tips).toEqual(['Rent chairs']);
  });

  it('accepts whole-number strings as quantities but not decimals or text', () => {
    const d = parseDesign(
      {
        items: [
          { ...chair, quantity: '60' },
          { ...chair, quantity: '2.5' },
          { ...chair, quantity: 'lots' },
        ],
      },
      [],
    );
    expect(d.items.map((i) => i.quantity)).toEqual([60]);
  });

  it('rejects an answer with no usable items', () => {
    expect(() => parseDesign({ items: [] }, [])).toThrow();
    expect(() => parseDesign('nonsense', [])).toThrow();
  });
});
