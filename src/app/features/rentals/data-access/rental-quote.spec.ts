import {
  calculateRentalQuote,
  comparePurchaseAndRental,
  RentalProduct,
  StockReservation,
  suggestMultiCompanyRental,
  suggestRentalAlternatives,
} from './rental-quote';

describe('suggestMultiCompanyRental', () => {
  const chairs: RentalProduct = {
    id: '1', companyId: '1', name: 'Chairs', categoryId: 'chair',
    stock: 20, dailyRate: 2, salePrice: 25, deliveryFee: 10, minimumDays: 1,
  };
  const period = { startDate: '2026-12-18', endDate: '2026-12-21', quantity: 15 };
  const reservations: StockReservation[] = [
    { productId: '1', companyId: '1', startDate: '2026-12-18', endDate: '2026-12-21', quantity: 15, kind: 'rental' },
  ];

  it('splits only the unavailable balance across matching available companies and includes each delivery fee', () => {
    const vendorTwo = {
      ...chairs, id: '2', companyId: '2', name: 'Event seating', stock: 8,
      dailyRate: 1.5, deliveryFee: 12,
    };
    const vendorThree = {
      ...chairs, id: '3', companyId: '3', name: 'Banquet chairs', stock: 6,
      dailyRate: 2, deliveryFee: 6,
    };
    const sameCompany = { ...chairs, id: '4', stock: 50 };
    const differentCategory = { ...vendorThree, id: '5', companyId: '4', categoryId: 'table' };

    expect(suggestMultiCompanyRental(chairs, [chairs, vendorTwo, vendorThree, sameCompany, differentCategory], reservations, period))
      .toMatchObject({
        requestedQuantity: 15,
        availableQuantity: 15,
        complete: true,
        total: 125.5,
        offers: [
          { product: { companyId: '1' }, quantity: 5, deposit: 7.5, total: 47.5 },
          { product: { companyId: '2' }, quantity: 8, deposit: 9, total: 57 },
          { product: { companyId: '3' }, quantity: 2, deposit: 3, total: 21 },
        ],
      });
  });

  it('does not offer a split when no other company has matching available stock', () => {
    expect(suggestMultiCompanyRental(chairs, [chairs, { ...chairs, id: '4', stock: 50 }], reservations, period))
      .toBeNull();
  });
});

describe('suggestRentalAlternatives', () => {
  const chairs: RentalProduct = {
    id: '1', companyId: '1', name: 'Chairs',
    stock: 20, dailyRate: 2, salePrice: 25, deliveryFee: 10, minimumDays: 1,
  };
  const reservations: StockReservation[] = [
    { productId: '1', companyId: '1', startDate: '2026-12-18', endDate: '2026-12-21', quantity: 12, kind: 'rental' },
    { productId: '1', companyId: '1', startDate: '2026-12-21', endDate: '2026-12-21', quantity: 10, kind: 'block' },
  ];
  const period = { startDate: '2026-12-18', endDate: '2026-12-21' };

  it('keeps the same duration and skips days occupied by rentals or maintenance', () => {
    expect(suggestRentalAlternatives(chairs, reservations, { ...period, quantity: 11 })).toEqual({
      reducedQuantity: 8,
      nextPeriod: { startDate: '2026-12-22', endDate: '2026-12-25' },
      exceedsStock: false,
    });
  });

  it('does not offer another date for a quantity above total stock', () => {
    expect(suggestRentalAlternatives(chairs, reservations, { ...period, quantity: 21 })).toEqual({
      reducedQuantity: 8, nextPeriod: null, exceedsStock: true,
    });
  });

  it('finds the next release even if it is more than fourteen days away', () => {
    const extended: StockReservation[] = [
      { ...reservations[0], endDate: '2027-02-02' },
      { ...reservations[1], endDate: '2027-02-15', companyId: '2' },
    ];
    expect(suggestRentalAlternatives(chairs, extended, { ...period, quantity: 11 })?.nextPeriod).toEqual({
      startDate: '2027-02-02', endDate: '2027-02-05',
    });
  });

  it('does not offer an alternative when the selected quantity is available', () => {
    expect(suggestRentalAlternatives(chairs, reservations, { ...period, quantity: 8 })).toBeNull();
  });

  it('compares purchase and rental with delivery and excludes the refundable deposit', () => {
    const quote = calculateRentalQuote(chairs, [], period, 5);
    expect(quote?.total).toBe(47.5);
    expect(quote && comparePurchaseAndRental(chairs, quote, 5)).toEqual({
      purchase: 135, rental: 40, rentalPayable: 47.5, refundableDeposit: 7.5,
      difference: 95, cheaper: 'rental', purchaseCheaperFromDay: 13,
    });
    expect(quote && comparePurchaseAndRental({ ...chairs, salePrice: null }, quote, 5)).toBeNull();
  });

  it('identifies the first strictly cheaper purchase day after a tie', () => {
    const tied = { ...chairs, salePrice: 6 };
    const quote = calculateRentalQuote(tied, [], period, 5);
    expect(quote && comparePurchaseAndRental(tied, quote, 5)).toMatchObject({
      cheaper: 'equal', difference: 0, purchaseCheaperFromDay: 4,
    });
  });
});

describe('calculateRentalQuote', () => {
  it('rounds the deposit to the nearest fils after calculating it on the rental subtotal', () => {
    const product: RentalProduct = {
      id: '1', companyId: '1', name: 'Chairs', stock: 20,
      dailyRate: 0.01, deliveryFee: 0.05, salePrice: null, minimumDays: 1,
    };
    const period = { startDate: '2026-12-18', endDate: '2026-12-19' };

    expect(calculateRentalQuote(product, [], period, 3))
      .toMatchObject({ rentalCost: 0.03, deposit: 0.008, total: 0.088 });
  });
});
