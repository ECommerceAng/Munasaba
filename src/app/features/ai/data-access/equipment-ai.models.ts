import { Product } from '../../marketplace/data-access/marketplace.models';

export type EquipmentAiMode =
  'recommend' | 'compare' | 'seller' | 'enhance' | 'condition' | 'visual' | 'pricing' | 'tracking';
export const EQUIPMENT_TOOLS: {
  mode: EquipmentAiMode;
  title: string;
  feature: string;
  seller: boolean;
}[] = [
  {
    mode: 'recommend',
    title: 'Equipment recommendations',
    feature: 'equipment-recommendation',
    seller: false,
  },
  {
    mode: 'compare',
    title: 'Smart offer comparison',
    feature: 'smart-offer-comparison',
    seller: false,
  },
  {
    mode: 'visual',
    title: 'Visual product search',
    feature: 'visual-product-search',
    seller: false,
  },
  { mode: 'seller', title: 'Seller assistant', feature: 'seller-assistant', seller: true },
  { mode: 'enhance', title: 'Product photo enhancer', feature: 'image-enhancer', seller: true },
  { mode: 'condition', title: 'Visible condition check', feature: 'condition-check', seller: true },
  { mode: 'pricing', title: 'Pricing advisor', feature: 'dynamic-pricing', seller: true },
  { mode: 'tracking', title: 'Equipment tracking', feature: 'inventory-tracking', seller: true },
];
export interface EquipmentAiInput {
  request: string;
  guests: number;
  quantity: number;
  offerType: '' | 'sale' | 'rent';
  budget: number | null;
  startDate: string;
  endDate: string;
  eventId: string | null;
  productId: string;
  selectedIds: string[];
  language: 'en' | 'ar';
}
export interface EquipmentNeed {
  name: string;
  quantity: number;
  categoryId: string | null;
  keywords: string[];
}
export interface EquipmentOffer {
  product: Product;
  quantity: number;
  unitPrice: number;
  total: number;
  delivery: number;
  deposit: number;
  available: number | null;
  reason: string;
  sufficient: boolean;
}
export interface ProductDraftSuggestion {
  name: string;
  description: string;
  categoryId: string | null;
  keywords: string[];
  specifications: Record<string, string>;
  condition: string | null;
  suggestedPrice: number | null;
  offerType: 'sale' | 'rent';
}
export interface PhotoAdjustments {
  brightness: number;
  contrast: number;
  sharpness: number;
  plainBackground: boolean;
}
export interface EquipmentAiResult {
  summary: string;
  warnings: string[];
  offers: EquipmentOffer[];
  needs: EquipmentNeed[];
  draft?: ProductDraftSuggestion;
  findings?: string[];
  confidence?: number;
  photo?: PhotoAdjustments;
  pricing?: {
    suggested: number | null;
    median: number | null;
    sampleCount: number;
    confirmedUnits: number;
    reservedUnits: number;
    scope: string;
  };
  sessionId?: string;
  model?: string;
  processingTimeMs?: number;
}
export interface AssetInspection {
  at: string;
  location: string;
  condition: string;
  quantity: number;
  note: string;
}
export interface AssetTracking {
  code: string;
  location: string;
  inspections: AssetInspection[];
}

export function aiRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('The AI answer has an invalid structure.');
  return value as Record<string, unknown>;
}
export function aiText(value: unknown, max = 700): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}
export function aiTexts(value: unknown, max = 8): string[] {
  return Array.isArray(value)
    ? value
        .map((v) => aiText(v))
        .filter(Boolean)
        .slice(0, max)
    : [];
}
export function positiveUnits(value: unknown): number {
  const number = typeof value === 'number' ? value : NaN;
  if (!Number.isSafeInteger(number) || number < 1 || number > 100000)
    throw new Error('Quantities must be positive whole numbers.');
  return number;
}
export function medianPrice(values: number[]): number | null {
  const sorted = values.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return (
    Math.round(
      (sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2) * 1000,
    ) / 1000
  );
}
export function parseNeeds(raw: unknown, categoryIds: string[]): EquipmentNeed[] {
  const data = aiRecord(raw);
  if (!Array.isArray(data['needs']) || !data['needs'].length)
    throw new Error('The model could not identify equipment. Add more detail and try again.');
  return data['needs'].slice(0, 12).map((value) => {
    const need = aiRecord(value);
    const name = aiText(need['name'], 100);
    if (!name) throw new Error('The model returned an unnamed equipment item.');
    return {
      name,
      quantity: positiveUnits(need['quantity']),
      categoryId: categoryIds.includes(String(need['categoryId']))
        ? String(need['categoryId'])
        : null,
      keywords: aiTexts(need['keywords'], 8),
    };
  });
}
export function matchEquipment(need: EquipmentNeed, products: Product[]): Product[] {
  const words = [need.name, ...need.keywords]
    .map((w) => w.toLowerCase())
    .filter((w) => w.length > 1);
  return products
    .map((product) => {
      const title = product.name.toLowerCase();
      const text =
        `${product.name} ${product.category} ${product.description} ${JSON.stringify(product.specifications || {})}`.toLowerCase();
      const score =
        (need.categoryId && product.categoryId === need.categoryId ? 10 : 0) +
        words.reduce((sum, w) => sum + (title.includes(w) ? 5 : text.includes(w) ? 1 : 0), 0);
      return { product, score };
    })
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score || b.product.quantity - a.product.quantity)
    .slice(0, 3)
    .map((m) => m.product);
}
export function assetCode(companyId: string, productId: string): string {
  return `EVT:${encodeURIComponent(companyId)}:${encodeURIComponent(productId)}`;
}
export function productFromAssetCode(code: string, companyId: string): string {
  const parts = code.trim().split(':');
  try {
    if (
      parts.length === 3 &&
      parts[0] === 'EVT' &&
      decodeURIComponent(parts[1]) === companyId &&
      parts[2]
    )
      return decodeURIComponent(parts[2]);
  } catch {
    /* Invalid label. */
  }
  throw new Error('This equipment label does not belong to your company.');
}
export function trackingFor(product: Product): AssetTracking {
  const specs =
    typeof product.specifications === 'object' && product.specifications
      ? product.specifications
      : {};
  const stored = specs['_inventoryTracking'] as Partial<AssetTracking> | undefined;
  return {
    code: assetCode(product.companyId || '', product.id || ''),
    location: aiText(stored?.location, 150),
    inspections: Array.isArray(stored?.inspections) ? stored!.inspections.slice(-50) : [],
  };
}
