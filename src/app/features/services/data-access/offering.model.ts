export type OfferingKind = 'service' | 'venue' | 'catering';

export interface OfferingPackage {
  id: string;
  name: string;
  description: string;
  price: number;
  priceUnit: 'event' | 'person' | 'hour' | 'day';
  minimumGuests?: number;
  includes: string[];
}

/** UI view of a live /services resource. Wire fields are defined in the API contract. */
export interface Offering {
  id: string;
  kind: OfferingKind;
  title: string;
  subtitle: string;
  description: string;
  category: string;
  categoryId: string;
  companyId: string;
  companyName: string;
  city: string;
  governorate: string;
  area: string;
  priceFrom: number;
  priceUnit: 'event' | 'person' | 'hour' | 'day';
  rating: number;
  reviewCount: number;
  capacity?: number;
  minimumGuests?: number;
  duration?: string;
  amenities: string[];
  images: string[];
  packages: OfferingPackage[];
  featured: boolean;
  active: boolean;
  apiRecord?: ApiService;
}

export type CreateOfferingInput = Omit<Offering, 'id' | 'rating' | 'reviewCount'> & { id?: string };
import type { ApiService } from './member-five-api.contract';

