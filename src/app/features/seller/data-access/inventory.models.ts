import { normalizeProductQuantities, Product } from '../../marketplace/data-access/marketplace.models';

export interface InventoryCounts {
  total: number;
  sold: number;
  rented: number;
  available: number;
}

export function inventoryCounts(product: Product): InventoryCounts {
  const normalized = normalizeProductQuantities(product);
  return { total: normalized.totalQuantity!, sold: normalized.soldQuantity!,
    rented: normalized.rentedQuantity!, available: normalized.quantity };
}
