import { normalizeProductQuantities, Product } from '../../marketplace/data-access/marketplace.models';

export interface InventoryCounts {
  total: number;
  sold: number;
  rented: number;
  available: number;
  reserved: number;
}

export function inventoryCounts(product: Product): InventoryCounts {
  const normalized = normalizeProductQuantities(product);
  return { total: normalized.totalQuantity!, sold: normalized.soldQuantity!,
    rented: normalized.rentedQuantity!, reserved: normalized.reservedQuantity || 0, available: normalized.quantity };
}
