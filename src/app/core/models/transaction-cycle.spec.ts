import type { AvailabilityBlock } from '../../features/rentals/data-access/rental-api.models';
import { SalesOrder, orderUnits, nextOrderStatuses } from './order.model';
import {
  normalizeProductQuantities,
  Product,
} from '../../features/marketplace/data-access/marketplace.models';
import {
  calculateRentalQuote,
  RentalProduct,
} from '../../features/rentals/data-access/rental-quote';
import {
  bookingConflict,
  serviceBlocked,
} from '../../features/services/data-access/booking-availability';
import { ApiBooking } from '../../features/services/data-access/member-five-api.contract';

describe('Transaction consistency', () => {
  it('does not invent total inventory from a stale available counter', () => {
    const product = normalizeProductQuantities({
      totalQuantity: 10,
      soldQuantity: 3,
      rentedQuantity: 2,
      reservedQuantity: 4,
      quantity: 900,
    } as Product);
    expect(product.totalQuantity).toBe(10);
    expect(product.quantity).toBe(1);
  });
  it('does not deduct legacy seeded sales twice and releases cancelled reservations', () => {
    const base = {
      inventoryPolicy: 'reserved-v1',
      items: [{ productId: '1', quantity: 3 }],
    } as SalesOrder;
    expect(
      orderUnits(
        [
          { ...base, orderStatus: 'pending' },
          { ...base, orderStatus: 'cancelled' },
          { ...base, orderStatus: 'delivered', inventoryPolicy: undefined },
        ],
        '1',
      ),
    ).toBe(3);
    expect(nextOrderStatuses({ ...base, orderStatus: 'delivered' }, false)).toEqual([]);
  });
  it('uses the cheaper weekly rental price and respects the supplier availability period', () => {
    const product: RentalProduct = {
      id: '1',
      companyId: 'c1',
      name: 'Chairs',
      stock: 10,
      dailyRate: 10,
      weeklyRate: 50,
      deliveryFee: 5,
      minimumDays: 1,
      salePrice: null,
      availabilityStart: '2026-12-10',
      availabilityEnd: '2026-12-31',
    };
    expect(
      calculateRentalQuote(product, [], { startDate: '2026-12-10', endDate: '2026-12-18' }, 2),
    ).toMatchObject({ rentalCost: 120, deposit: 30, total: 155 });
    expect(
      calculateRentalQuote(product, [], { startDate: '2026-12-09', endDate: '2026-12-18' }, 1),
    ).toBeNull();
  });
  it('reserves overlapping booking times while allowing adjacent slots, other days, resources and cancellations', () => {
    const slot = {
      serviceId: 's1',
      bookingDate: '2026-12-20',
      startTime: '10:00',
      endTime: '11:00',
    };
    const current = { ...slot, id: 'b1', status: 'confirmed' } as ApiBooking;
    expect(bookingConflict([current], { ...slot, startTime: '10:30', endTime: '12:00' })).toBe(
      true,
    );
    expect(bookingConflict([current], { ...slot, startTime: '11:00', endTime: '12:00' })).toBe(
      false,
    );
    expect(bookingConflict([current], { ...slot, bookingDate: '2026-12-21' })).toBe(false);
    expect(bookingConflict([current], { ...slot, serviceId: 's2' })).toBe(false);
    expect(bookingConflict([{ ...current, status: 'cancelled' }], slot)).toBe(false);
    expect(bookingConflict([current], slot, 'b1')).toBe(false);
  });
  it('honours service closure blocks without confusing product IDs with service IDs', () => {
    const slot = {
      serviceId: 's1',
      bookingDate: '2026-12-20',
      startTime: '10:00',
      endTime: '11:00',
    };
    const block = {
      resourceId: 's1',
      resourceType: 'venue',
      status: 'active',
      startDate: '2026-12-20',
      endDate: '2026-12-20',
      startTime: null,
      endTime: null,
    } as AvailabilityBlock;
    expect(serviceBlocked([block], slot)).toBe(true);
    expect(serviceBlocked([{ ...block, resourceType: 'product' }], slot)).toBe(false);
    expect(serviceBlocked([{ ...block, startTime: '11:00', endTime: '12:00' }], slot)).toBe(false);
    expect(serviceBlocked([{ ...block, status: 'cancelled' }], slot)).toBe(false);
  });
});
