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
  verification?: string;
  period?: { startDate: string; endDate: string };
  need?: string;
  withinBudget?: boolean;
  rating?: number | null;
}
export interface ProductDraftSuggestion {
  name: string;
  description: string;
  categoryId: string | null;
  categoryName?: string | null;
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
  budget?: { limit: number; estimate: number | null; complete: boolean };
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
    rentalDays?: number;
    currentPeriodRentalCost?: number;
    historicalBookings?: number;
    range?: { low: number; high: number };
    explanationAvailable?: boolean;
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
  reportUrl?: string;
  reportLinkedAt?: string;
}
export function equipmentPdfUrl(value: string): string {
  try {
    const url = new URL(value.trim());
    if (url.protocol === 'https:' && !url.username && !url.password && url.hostname.includes('.') &&
      !url.hostname.startsWith('127.') && value.length <= 1500) return url.href;
  } catch { /* Show one clear validation message for malformed and local URLs. */ }
  throw new Error('Use an HTTPS viewing link to an uploaded PDF, not a local file or localhost address.');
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
  const needs = data['needs'].slice(0, 8).map((value) => {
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
  const unique = new Map<string, EquipmentNeed>();
  for (const need of needs) {
    const key = `${need.categoryId || ''}:${normalizeEquipmentText(need.name)}`;
    const existing = unique.get(key);
    if (existing) {
      existing.quantity = positiveUnits(existing.quantity + need.quantity);
      existing.keywords = [...new Set([...existing.keywords, ...need.keywords])].slice(0, 8);
    } else unique.set(key, need);
  }
  return [...unique.values()];
}
function normalizeEquipmentText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
// A shared shape or colour is not enough to make two kinds of equipment interchangeable.
const EQUIPMENT_KINDS = [
  'tables?|طاولات|طاوله|طاولة|موائد|مائدة',
  'chairs?|armchairs?|كراسي|كرسي|مقاعد|مقعد',
  'sofas?|couches|couch|كنبات|كنبة|كنب|ارائك|اريكة',
  'ottomans?|poufs?|عثمانيات|عثماني|بوف',
  'lecterns?|podiums?|منابر|منبر|منصة خطاب',
  'screens?|projectors?|شاشات|شاشة|بروجكتر',
  'lights?|lighting|اضاءة|اضاءات|كشافات|كشاف',
  'microphones?|ميكروفونات|ميكروفون|مايك',
  'speakers?|loudspeakers?|sound system|audio system|سماعات|سماعة|نظام صوت',
  'stages?|منصات|منصة|مسرح',
  'canop(?:y|ies)|tents?|خيام|خيمة|مظلات|مظلة',
  'barriers?|حواجز|حاجز',
];
const equipmentKindPattern = (kind: string) =>
  new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:ال)?(?:${kind})(?=$|[^\\p{L}\\p{N}])`, 'u');
function equipmentKinds(text: string): string[] {
  return EQUIPMENT_KINDS.filter(kind => equipmentKindPattern(kind).test(text));
}

/** Explicit quantities in the request take precedence over a model's placeholder quantity. */
export function requestedEquipmentQuantity(request: string, need: EquipmentNeed, minimum: number): number {
  const text = normalizeEquipmentText(request.replace(/[٠-٩۰-۹]/g, digit =>
    String(digit.charCodeAt(0) - (digit >= '۰' ? 0x6f0 : 0x660))));
  const kinds = equipmentKinds(normalizeEquipmentText(need.name));
  const quantities: number[] = [];
  for (const kind of kinds) {
    const before = new RegExp(`(?:^| )([0-9]+) ((?:[\\p{L}]+ ){0,3})(?:ال)?(?:${kind})(?=$| )`, 'gu');
    for (const match of text.matchAll(before)) {
      // Do not turn a guest count, budget or price into an equipment quantity.
      if (/guests?|people|attendees?|jod|usd|eur|dinars?|dollars?|budget|and|ضيف|ضيوف|شخص|اشخاص|دينار|دولار|ميزانية|و /u.test(match[2])) continue;
      const value = Number(match[1]);
      if (Number.isSafeInteger(value) && value >= 1 && value <= 100000) quantities.push(value);
    }
    const after = new RegExp(`(?:^| )(?:ال)?(?:${kind}) (?:quantity |qty |x )([0-9]+)(?=$| )`, 'gu');
    for (const match of text.matchAll(after)) {
      const value = Number(match[1]);
      if (Number.isSafeInteger(value) && value >= 1 && value <= 100000) quantities.push(value);
    }
  }
  return Math.max(minimum, quantities.length ? Math.max(...quantities) : need.quantity);
}

export function matchEquipment(need: EquipmentNeed, products: Product[]): Product[] {
  const generic = new Set([
    'event',
    'events',
    'equipment',
    'product',
    'products',
    'for',
    'and',
    'the',
    'party',
    'معدات',
    'منتج',
    'منتجات',
    'للحفلات',
    'الحفل',
    'من',
    'في',
  ]);
  const words = [need.name, ...need.keywords]
    .flatMap((w) => normalizeEquipmentText(w).split(' '))
    .filter((w) => w.length > 1 && !generic.has(w));
  const matches = (text: string, word: string) =>
    text.split(' ').some((token) => token === word || token === word + 's' || word === token + 's');
  const kinds = equipmentKinds(normalizeEquipmentText(need.name));
  const requiredKinds = kinds.length ? kinds : equipmentKinds(normalizeEquipmentText(need.keywords.join(' ')));
  return products
    .filter((p) => !need.categoryId || !p.categoryId || p.categoryId === need.categoryId)
    .filter(p => {
      if (!requiredKinds.length) return true;
      const titleKinds = equipmentKinds(normalizeEquipmentText(p.name));
      const productKinds = titleKinds.length ? titleKinds : equipmentKinds(normalizeEquipmentText(p.description || ''));
      return requiredKinds.some(kind => productKinds.includes(kind));
    })
    .map((product) => {
      const title = normalizeEquipmentText(product.name);
      const text = normalizeEquipmentText(
        `${product.name} ${product.description} ${JSON.stringify(product.specifications || {})}`,
      );
      const relevance = [...new Set(words)].reduce(
        (sum, w) => sum + (matches(title, w) ? 5 : matches(text, w) ? 1 : 0),
        0,
      );
      const score =
        relevance > 0
          ? relevance + (need.categoryId && product.categoryId === need.categoryId ? 3 : 0)
          : 0;
      return { product, score };
    })
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score || b.product.quantity - a.product.quantity)
    .slice(0, 12)
    .map((m) => m.product);
}
export function assetCode(companyId: string, productId: string): string {
  return `EVT:${encodeURIComponent(companyId)}:${encodeURIComponent(productId)}`;
}
export function assetTrackingUrl(
  product: Pick<Product, 'id' | 'companyId'>,
  origin: string,
): string {
  const url = new URL('/ai/inventory-tracking', origin);
  url.searchParams.set('productId', product.id || '');
  url.searchParams.set('companyId', product.companyId || '');
  return url.href;
}
export function productFromAssetCode(code: string, companyId: string, origin?: string): string {
  try {
    const url = new URL(code.trim());
    if (
      origin &&
      url.origin === new URL(origin).origin &&
      url.pathname === '/ai/inventory-tracking' &&
      url.searchParams.getAll('companyId').length === 1 &&
      url.searchParams.get('companyId') === companyId &&
      url.searchParams.getAll('productId').length === 1 &&
      url.searchParams.get('productId')
    )
      return url.searchParams.get('productId')!;
  } catch {
    /* Older printed EVT labels remain supported below. */
  }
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
    location: aiText(stored?.location, 150) || product.location || '',
    inspections: Array.isArray(stored?.inspections)
      ? [...stored.inspections].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 50)
      : [],
    reportUrl: aiText(stored?.reportUrl, 1500),
    reportLinkedAt: aiText(stored?.reportLinkedAt, 50),
  };
}
