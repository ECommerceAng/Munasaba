import type { AvailabilityBlock, Rental } from './rental-api.models';

export const RENTAL_DEPOSIT_RATE = 0.25;

export interface RentalPeriod {
  startDate: string;
  endDate: string;
}

export interface RentalSelection extends RentalPeriod {
  quantity: number | null;
}

export interface RentalProduct {
  id: string;
  companyId: string;
  companyName?: string;
  name: string;
  categoryId?: string;
  stock: number;
  dailyRate: number;
  weeklyRate?: number;
  availabilityStart?: string;
  availabilityEnd?: string;
  salePrice: number | null;
  deliveryFee: number;
  minimumDays: number;
}

export interface SplitRentalOffer {
  product: RentalProduct;
  quantity: number;
  rentalCost: number;
  deliveryFee: number;
  deposit: number;
  total: number;
}

export interface PurchaseOfferForComparison {
  id: string;
  companyId: string;
  companyName: string;
  name: string;
  categoryId?: string;
  salePrice: number;
  availableQuantity: number;
  deliveryFee: number;
}

export interface RentalOfferForComparison extends RentalProduct {
  companyName: string;
}

export interface EquipmentCostOffer {
  id: string;
  offerType: 'purchase' | 'rental';
  equipmentName: string;
  companyName: string;
  quantity: number;
  itemCost: number;
  deliveryFee: number;
  refundableDeposit: number;
  totalCost: number;
  amountDue: number;
  recommended: boolean;
}

/** Compares active, same-equipment purchase and rental offers for one quantity and period. */
export function compareAvailableEquipmentOffers(
  equipment: Pick<RentalProduct, 'name' | 'categoryId'>,
  purchaseOffers: readonly PurchaseOfferForComparison[],
  rentalOffers: readonly RentalOfferForComparison[],
  reservations: readonly StockReservation[],
  selection: RentalSelection,
): EquipmentCostOffer[] {
  const quantity = selection.quantity;
  if (quantity === null || !Number.isInteger(quantity) || quantity < 1) return [];

  const normalize = (name: string) => name.trim().toLocaleLowerCase().replace(/\s+/g, ' ');
  const sameEquipment = (candidate: { name: string; categoryId?: string }) =>
    normalize(candidate.name) === normalize(equipment.name) &&
    (!equipment.categoryId || !candidate.categoryId || equipment.categoryId === candidate.categoryId);

  const purchases: EquipmentCostOffer[] = purchaseOffers
    .filter(offer => sameEquipment(offer) && offer.availableQuantity >= quantity &&
      Number.isFinite(offer.salePrice) && offer.salePrice >= 0 &&
      Number.isFinite(offer.deliveryFee) && offer.deliveryFee >= 0)
    .map(offer => {
      const itemCost = Math.round(offer.salePrice * quantity * 1000) / 1000;
      const totalCost = Math.round((itemCost + offer.deliveryFee) * 1000) / 1000;
      return {
        id: offer.id,
        offerType: 'purchase' as const,
        equipmentName: offer.name,
        companyName: offer.companyName,
        quantity,
        itemCost,
        deliveryFee: offer.deliveryFee,
        refundableDeposit: 0,
        totalCost,
        amountDue: totalCost,
        recommended: false,
      };
    });

  const rentals: EquipmentCostOffer[] = rentalOffers
    .filter(sameEquipment)
    .flatMap(offer => {
      const quote = calculateRentalQuote(offer, reservations, selection, quantity);
      if (!quote?.canRent) return [];
      return [{
        id: offer.id,
        offerType: 'rental' as const,
        equipmentName: offer.name,
        companyName: offer.companyName,
        quantity,
        itemCost: quote.rentalCost,
        deliveryFee: offer.deliveryFee,
        refundableDeposit: quote.deposit,
        // A refundable deposit affects cash due now, but is not a permanent equipment cost.
        totalCost: Math.round((quote.rentalCost + offer.deliveryFee) * 1000) / 1000,
        amountDue: quote.total,
        recommended: false,
      }];
    });

  const offers = [...purchases, ...rentals].sort((first, second) =>
    first.totalCost - second.totalCost || first.companyName.localeCompare(second.companyName));
  const lowestCost = offers[0]?.totalCost;
  return offers.map(offer => ({ ...offer, recommended: offer.totalCost === lowestCost }));
}

/** Suggests a quantity split across separate equipment companies for the same dates. */
export function suggestMultiCompanyRental(
  product: RentalProduct,
  catalog: readonly RentalProduct[],
  reservations: readonly StockReservation[],
  selection: RentalSelection,
) {
  const requested = selection.quantity;
  const baseQuote = calculateRentalQuote(product, reservations, selection, requested);
  if (!baseQuote || baseQuote.canRent || requested === null) return null;

  const normalize = (value: string) => value.trim().toLocaleLowerCase().replace(/\s+/g, ' ');
  const sameKind = (candidate: RentalProduct) => product.categoryId && candidate.categoryId
    ? candidate.categoryId === product.categoryId
    : normalize(candidate.name) === normalize(product.name);
  const candidates = catalog
    .filter(candidate => candidate.id !== product.id && candidate.companyId !== product.companyId && sameKind(candidate))
    .map(candidate => {
      const quote = calculateRentalQuote(candidate, reservations, selection, requested);
      return { product: candidate, available: quote?.available ?? 0, days: quote?.days ?? 0 };
    })
    .filter(candidate => candidate.available > 0 && candidate.days > 0)
    .sort((first, second) => first.product.dailyRate - second.product.dailyRate ||
      first.product.deliveryFee - second.product.deliveryFee || first.product.companyId.localeCompare(second.product.companyId));

  let remaining = requested;
  const offers: SplitRentalOffer[] = [];
  for (const candidate of [{ product, available: baseQuote.available, days: baseQuote.days }, ...candidates]) {
    if (remaining <= 0) break;
    const quantity = Math.min(remaining, candidate.available);
    if (quantity < 1) continue;
    offers.push({
      product: candidate.product,
      quantity,
      deliveryFee: candidate.product.deliveryFee,
      ...rentalPriceBreakdown(candidate.product, candidate.days, quantity),
    });
    remaining -= quantity;
  }
  if (!offers.some(offer => offer.product.companyId !== product.companyId)) return null;
  return {
    offers,
    requestedQuantity: requested,
    availableQuantity: requested - remaining,
    complete: remaining === 0,
    total: offers.reduce((sum, offer) => sum + offer.total, 0),
  };
}

export interface StockReservation extends RentalPeriod {
  productId: string;
  companyId: string;
  quantity: number | null;
  kind: 'rental' | 'block';
}

export function getStockReservations(
  rentals: readonly Rental[],
  blocks: readonly AvailabilityBlock[],
): StockReservation[] {
  const rentalReservations = rentals
    .filter(({ rentalStatus }) => rentalStatus === 'approved' || rentalStatus === 'delivered')
    .flatMap(({ companyId, startDate, endDate, items }) =>
      items.map(({ productId, quantity }) => ({
        productId, companyId, startDate, endDate, quantity, kind: 'rental' as const,
      })),
    );
  const blockedStock = blocks
    .filter(({ status, resourceType }) => status === 'active' && resourceType === 'product')
    .map(({ companyId, resourceId, startDate, endDate, blockedQuantity }) => ({
      productId: resourceId,
      companyId,
      startDate,
      endDate,
      quantity: blockedQuantity,
      kind: 'block' as const,
    }));
  return [...rentalReservations, ...blockedStock];
}

const millisecondsPerDay = 86_400_000;

export function calendarDay(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    return NaN;
  }
  return timestamp / millisecondsPerDay;
}

function reservationEndDay(reservation: StockReservation): number {
  return calendarDay(reservation.endDate) + Number(reservation.kind === 'block');
}

export function getDailyStock(product: RentalProduct, reservations: readonly StockReservation[], date: string) {
  const day = calendarDay(date);
  let booked = 0;
  let blocked = 0;
  for (const reservation of reservations) {
    if (reservation.productId !== product.id || reservation.companyId !== product.companyId ||
        !(calendarDay(reservation.startDate) <= day && day < reservationEndDay(reservation))) continue;
    const amount = reservation.quantity ?? product.stock;
    if (reservation.kind === 'block') blocked += amount;
    else booked += amount;
  }
  return { date, booked, blocked, available: Math.max(0, product.stock - booked - blocked) };
}

export function nextCalendarDate(start: string, offset: number): string {
  return new Date((calendarDay(start) + offset) * millisecondsPerDay).toISOString().slice(0, 10);
}

export function calculateLateReturn(
  rental: Pick<Rental, 'startDate' | 'endDate' | 'items'>,
  actualReturnDate: string,
) {
  const actual = calendarDay(actualReturnDate);
  const start = calendarDay(rental.startDate);
  const agreedReturn = calendarDay(rental.endDate);
  if (!(agreedReturn > start && actual >= start)) return null;

  const lateDays = Math.max(0, actual - agreedReturn);
  const dailyTotal = rental.items.reduce((sum, item) => sum + item.unitDailyPrice * item.quantity, 0);
  const lateFee = Math.round(dailyTotal * lateDays * 1000) / 1000;
  return { lateDays, lateFee };
}

export function rentalUnitCost(product: {dailyRate: number; weeklyRate?: number}, days: number): number {
  const daily = product.dailyRate * days;
  const weekly = product.weeklyRate && product.weeklyRate > 0 ? Math.floor(days / 7) * product.weeklyRate + days % 7 * product.dailyRate : daily;
  return Math.round(Math.min(daily, weekly) * 1000) / 1000;
}

function rentalPriceBreakdown(product: RentalProduct, days: number, quantity: number) {
  const rentalCostInFils = Math.round(rentalUnitCost(product, days) * 1000) * quantity;
  const depositInFils = Math.round(rentalCostInFils * RENTAL_DEPOSIT_RATE);
  const deliveryInFils = Math.round(product.deliveryFee * 1000);
  return {
    rentalCost: rentalCostInFils / 1000,
    deposit: depositInFils / 1000,
    total: (rentalCostInFils + deliveryInFils + depositInFils) / 1000,
  };
}

export function calculateRentalQuote(
  product: RentalProduct,
  bookings: readonly StockReservation[],
  period: RentalPeriod,
  quantity: number | null,
) {
  const start = calendarDay(period.startDate);
  const end = calendarDay(period.endDate);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return null;
  }
  if (end - start < product.minimumDays || (product.availabilityStart && period.startDate < product.availabilityStart) || (product.availabilityEnd && period.endDate > product.availabilityEnd)) return null;
  if (quantity === null || !Number.isInteger(quantity) || quantity < 1) {
    return null;
  }

  const changes = new Map<number, number>();
  for (const booking of bookings) {
    if (booking.productId !== product.id || booking.companyId !== product.companyId) continue;
    const firstDay = Math.max(start, calendarDay(booking.startDate));
    const endDay = Math.min(end, reservationEndDay(booking));
    if (!(firstDay < endDay)) continue;

    const reserved = booking.quantity ?? product.stock;
    changes.set(firstDay, (changes.get(firstDay) ?? 0) + reserved);
    changes.set(endDay, (changes.get(endDay) ?? 0) - reserved);
  }

  let booked = 0;
  let peakBooked = 0;
  for (const [, change] of [...changes].sort(([first], [second]) => first - second)) {
    booked += change;
    peakBooked = Math.max(peakBooked, booked);
  }

  const days = end - start;
  const available = Math.max(0, product.stock - peakBooked);
  return {
    days,
    peakBooked,
    available,
    canRent: quantity <= available,
    ...rentalPriceBreakdown(product, days, quantity),
  };
}

export function comparePurchaseAndRental(
  product: RentalProduct,
  quote: NonNullable<ReturnType<typeof calculateRentalQuote>>,
  quantity: number,
) {
  if (product.salePrice === null) return null;
  const purchase = Math.round((product.salePrice * quantity + product.deliveryFee) * 1000) / 1000;
  const rental = Math.round((quote.rentalCost + product.deliveryFee) * 1000) / 1000;
  const difference = Math.round(Math.abs(purchase - rental) * 1000) / 1000;
  const cheaper = purchase === rental ? 'equal' : purchase < rental ? 'purchase' : 'rental';
  const rentalPerDay = Math.round(product.dailyRate * quantity * 1000);
  const purchaseWithoutDelivery = Math.round(product.salePrice * quantity * 1000);
  const purchaseCheaperFromDay = rentalPerDay > 0 ? Math.floor(purchaseWithoutDelivery / rentalPerDay) + 1 : null;
  return {
    purchase,
    rental,
    rentalPayable: Math.round(quote.total * 1000) / 1000,
    refundableDeposit: quote.deposit,
    difference,
    cheaper,
    purchaseCheaperFromDay,
  };
}

export function suggestRentalAlternatives(
  product: RentalProduct,
  reservations: readonly StockReservation[],
  selection: RentalSelection,
) {
  const { startDate, endDate, quantity } = selection;
  const quote = calculateRentalQuote(product, reservations, selection, quantity);
  if (!quote || quote.canRent || quantity === null) return null;

  const reducedQuantity = quote.available > 0 ? quote.available : null;
  if (quantity > product.stock) {
    return { reducedQuantity, nextPeriod: null, exceedsStock: true };
  }

  const start = calendarDay(startDate);
  // Moving the start forward can improve availability only once occupied stock is released.
  const releaseDays = reservations
    .filter(item => item.productId === product.id && item.companyId === product.companyId)
    .map(reservationEndDay)
    .filter(day => Number.isFinite(day) && day > start);
  for (const releaseDay of [...new Set(releaseDays)].sort((first, second) => first - second)) {
    const offset = releaseDay - start;
    const period = {
      startDate: nextCalendarDate(startDate, offset),
      endDate: nextCalendarDate(endDate, offset),
    };
    if (calculateRentalQuote(product, reservations, period, quantity)?.canRent) {
      return { reducedQuantity, nextPeriod: period, exceedsStock: false };
    }
  }

  return { reducedQuantity, nextPeriod: null, exceedsStock: false };
}
