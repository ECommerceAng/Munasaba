import { Product } from '../../marketplace/data-access/marketplace.models';
import { Offering } from '../../services/data-access/offering.model';
import { ShopNeed, matchNeeds, pickedTotal } from './shopping-assistant';

const product = (id: string, name: string, salePrice: number, quantity: number, extra: Partial<Product> = {}): Product =>
  ({ id, name, company: `Co ${id}`, category: 'Furniture', location: '', description: '', imageUrl: '', salePrice,
    dailyRentalPrice: 0, weeklyRentalPrice: 0, quantity, condition: 'new', rating: 4, offerType: 'sale', ...extra }) as Product;
const service = (id: string, title: string, priceFrom: number, priceUnit: Offering['priceUnit']): Offering =>
  ({ id, kind: 'service', title, subtitle: '', description: '', category: 'Photography', categoryId: '', companyId: 'c',
    companyName: 'Studio', city: '', governorate: '', area: '', priceFrom, priceUnit, rating: 5, reviewCount: 1,
    amenities: [], images: [], packages: [], featured: false, active: true }) as Offering;
const need = (item: string, quantity: number, extra: Partial<ShopNeed> = {}): ShopNeed =>
  ({ item, keywords: [item], quantity, type: 'any', maxPrice: 0, ...extra });

describe('matchNeeds', () => {
  const products = [
    product('1', 'Plastic Chair', 3, 500),
    product('2', 'Gold Chiavari Chair', 9, 200),
    product('3', 'Cheap Chair', 2, 10),
    product('4', 'Round Table', 20, 50),
    product('5', 'Chair rental', 0, 300, { offerType: 'rent', dailyRentalPrice: 1 }),
  ];
  const services = [service('s1', 'Wedding Photographer', 400, 'event'), service('s2', 'Buffet', 12, 'person')];

  it('suggests the cheapest in-stock match first and lists alternatives', () => {
    const [chairs] = matchNeeds([need('chairs', 100, { maxPrice: 5 })], products, services);
    expect(chairs.options.map((o) => o.id)).toEqual(['1', '5', '2', '3']);
    expect(chairs.options[1].offer).toBe('rent');
    expect(chairs.options.find((o) => o.id === '3')!.short).toBe(true);
    expect(chairs.options.find((o) => o.id === '2')!.overMax).toBe(true);
    expect(chairs.options[0]).toMatchObject({ total: 300, link: '/marketplace/products/1', company: 'Co 1' });
  });

  it('matches services, prices per person, and respects the need type', () => {
    const [photo, food, table] = matchNeeds(
      [need('photographer', 1, { type: 'service' }), need('buffet', 150), need('table', 5, { type: 'service' })],
      products,
      services,
    );
    expect(photo.options[0]).toMatchObject({ id: 's1', total: 400, link: '/services/s1' });
    expect(food.options[0]).toMatchObject({ id: 's2', total: 1800 });
    expect(table.options).toEqual([]);
  });

  it('matches plural words such as tables and glasses', () => {
    const [tables, glasses] = matchNeeds([need('tables', 5), need('glasses', 10)], [...products, product('6', 'Wine Glass', 1, 99)], []);
    expect(tables.options[0].id).toBe('4');
    expect(glasses.options[0].id).toBe('6');
  });

  it('adds picked purchases and keeps rentals per day', () => {
    const results = matchNeeds([need('chairs', 100), need('table', 2)], products, services);
    expect(pickedTotal(results, [0, 0])).toEqual({ total: 340, perDay: 0 });
    expect(pickedTotal(results, [2, 0])).toEqual({ total: 40, perDay: 100 });
  });
});
