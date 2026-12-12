// Shopping part of the customer assistant.
// The model only turns the customer's words into a list of needs. Matching the needs to the
// catalog (products and services), prices and alternatives are done here in code, so the
// model never sees or invents records.
import { Product } from '../../marketplace/data-access/marketplace.models';
import { Offering } from '../../services/data-access/offering.model';

export interface ShopNeed {
  item: string;
  /** Search words: the item and close synonyms (e.g. chair, seat). */
  keywords: string[];
  quantity: number;
  type: 'product' | 'service' | 'any';
  /** Highest unit price the customer accepts, 0 = any. */
  maxPrice: number;
}

export interface ShopOption {
  id: string;
  type: 'product' | 'service';
  name: string;
  company: string;
  /** Unit price in JOD and what it is per (each, day, person, event, hour). */
  unitPrice: number;
  unit: string;
  /** Price for the asked quantity: sale products and per-person services; per-day for rentals. */
  total: number;
  /** sale, rent, or the service kind (service, venue, catering). */
  offer: string;
  available: number | null;
  rating: number;
  link: string;
  overMax: boolean;
  /** Not enough stock for the asked quantity. */
  short: boolean;
  raw: Product | Offering;
}

export interface NeedResult {
  need: ShopNeed;
  options: ShopOption[];
}

const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1);
/** "chairs" and "chair" should match each other. */
const stem = (w: string) =>
  w.length > 3 ? w.replace(/ies$/, 'y').replace(/(s|x|z|ch|sh)es$/, '$1').replace(/([^s])s$/, '$1') : w;

function score(need: ShopNeed, name: string, category: string, rest: string): number {
  const terms = [...new Set([...need.keywords, need.item].flatMap(words).map(stem))];
  const n = new Set(words(name).map(stem));
  const c = new Set(words(category).map(stem));
  const r = new Set(words(rest).map(stem));
  return terms.reduce((s, t) => s + (n.has(t) ? 3 : 0) + (c.has(t) ? 2 : 0) + (r.has(t) ? 1 : 0), 0);
}

const SERVICE_PATH: Record<string, string> = { service: '/services', venue: '/venues', catering: '/catering' };

function productOption(need: ShopNeed, p: Product): ShopOption {
  const sale = p.offerType === 'sale';
  const unitPrice = sale ? p.salePrice : p.dailyRentalPrice;
  return {
    id: p.id!,
    type: 'product',
    name: p.name,
    company: p.company,
    unitPrice,
    unit: sale ? 'each' : 'per day each',
    total: Math.round(unitPrice * need.quantity * 100) / 100,
    offer: sale ? 'sale' : 'rent',
    available: Number.isFinite(p.quantity) ? p.quantity : null,
    rating: p.rating || 0,
    link: `/marketplace/products/${p.id}`,
    overMax: !!need.maxPrice && unitPrice > need.maxPrice,
    short: p.stockVerified === false || !(p.quantity >= need.quantity),
    raw: p,
  };
}

function serviceOption(need: ShopNeed, s: Offering): ShopOption {
  const perPerson = s.priceUnit === 'person';
  return {
    id: s.id,
    type: 'service',
    name: s.title,
    company: s.companyName,
    unitPrice: s.priceFrom,
    unit: `per ${s.priceUnit}`,
    total: Math.round(s.priceFrom * (perPerson ? need.quantity : 1) * 100) / 100,
    offer: s.kind,
    available: s.capacity ?? null,
    rating: s.rating || 0,
    link: `${SERVICE_PATH[s.kind] ?? '/services'}/${s.id}`,
    overMax: !!need.maxPrice && s.priceFrom > need.maxPrice,
    short: !!s.capacity && perPerson && s.capacity < need.quantity,
    raw: s,
  };
}

/**
 * For each need: matching products and services, best first (best text match, then in stock,
 * within the price limit, cheaper, better rated). The first option is the suggestion, the rest are alternatives.
 */
export function matchNeeds(needs: ShopNeed[], products: Product[], services: Offering[], max = 4): NeedResult[] {
  return needs.map((need) => {
    const scored: { o: ShopOption; s: number }[] = [];
    if (need.type !== 'service')
      for (const p of products) {
        const s = score(need, p.name, p.category, `${p.description} ${p.material ?? ''}`);
        if (s > 0) scored.push({ o: productOption(need, p), s });
      }
    if (need.type !== 'product')
      for (const v of services.filter((v) => v.active !== false)) {
        const s = score(need, v.title, `${v.category} ${v.kind}`, `${v.subtitle} ${v.description} ${v.amenities.join(' ')}`);
        if (s > 0) scored.push({ o: serviceOption(need, v), s });
      }
    const best = Math.max(0, ...scored.map((x) => x.s));
    const options = scored
      // Keep only reasonably close matches so a word in a long description does not crowd out real ones.
      .filter((x) => x.s >= Math.min(3, best))
      .sort(
        (a, b) =>
          b.s - a.s ||
          Number(a.o.short) - Number(b.o.short) ||
          Number(a.o.overMax) - Number(b.o.overMax) ||
          // A rental total is per day, so it is not compared with a purchase price.
          Number(a.o.offer === 'rent') - Number(b.o.offer === 'rent') ||
          a.o.total - b.o.total ||
          b.o.rating - a.o.rating,
      )
      .slice(0, max)
      .map((x) => x.o);
    return { need, options };
  });
}

/** Sum of the picked options; rentals are per day, so they are listed apart. */
export function pickedTotal(results: NeedResult[], picked: number[]) {
  let total = 0;
  let perDay = 0;
  results.forEach((r, i) => {
    const o = r.options[picked[i] ?? 0];
    if (!o) return;
    if (o.offer === 'rent') perDay += o.total;
    else total += o.total;
  });
  return { total: Math.round(total * 100) / 100, perDay: Math.round(perDay * 100) / 100 };
}
