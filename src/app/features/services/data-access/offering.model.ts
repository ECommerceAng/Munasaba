export type OfferingKind = 'service' | 'venue' | 'catering';

export interface OfferingPackage {
  id: string;
  name: string;
  description: string;
  price: number;
  priceUnit: 'event' | 'person';
  minimumGuests?: number;
  includes: string[];
}

/** Shared contract for service, venue, and catering listings. */
export interface Offering {
  id: string;
  kind: OfferingKind;
  title: string;
  subtitle: string;
  description: string;
  category: string;
  companyId: string;
  companyName: string;
  city: string;
  area: string;
  priceFrom: number;
  priceUnit: 'event' | 'person';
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
}

export type CreateOfferingInput = Omit<Offering, 'id' | 'rating' | 'reviewCount'> & {
  id?: string;
};
