/** Wire contracts for Diaa's two MockAPI resources. Keep these field names aligned with
 * Eventora_Team_API_Assignment.html: /services (24 fields) and /bookings (21 fields).
 */
export type ApiServiceType = 'service' | 'venue' | 'catering' | 'package';
export type ApiPricingType = 'fixed' | 'perPerson' | 'perHour' | 'perDay';
export type ApiServiceStatus = 'draft' | 'active' | 'suspended';

export interface ApiLocation {
  city: string;
  area?: string;
  address?: string;
  serviceArea?: string[];
}

export interface ApiServicePackage {
  id: string;
  name: string;
  price: number;
  pricingType: ApiPricingType;
}

export interface ApiService {
  id: string;
  companyId: string;
  categoryId: string;
  name: string;
  type: ApiServiceType;
  description: string;
  images: string[];
  price: number;
  pricingType: ApiPricingType;
  location: ApiLocation;
  capacity: number | null;
  minimumGuests: number | null;
  amenities: string[];
  menu: Array<Record<string, unknown>>;
  packages: ApiServicePackage[];
  supportedEventTypes: string[];
  serviceDetails: Record<string, unknown>;
  bookingTerms: Record<string, unknown>;
  status: ApiServiceStatus;
  createdAt: string;
  tags: string[];
  venueDimensions: { lengthM: number; widthM: number; heightM?: number } | null;
  equipmentIncluded: Array<Record<string, unknown>>;
  sustainabilityDetails: Record<string, unknown>;
}

export type CreateApiService = Omit<ApiService, 'id'>;
export type UpdateApiService = Partial<CreateApiService>;

export type ApiBookingType = 'service' | 'venue' | 'catering' | 'package';
export type ApiBookingStatus = 'pending' | 'confirmed' | 'in-progress' | 'rejected' | 'completed' | 'cancelled';

export interface ApiBooking {
  id: string;
  bookingNumber: string;
  userId: string;
  companyId: string;
  serviceId: string;
  eventId: string | null;
  bookingType: ApiBookingType;
  packageId: string | null;
  packageSnapshot: Record<string, unknown>;
  eventType: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  guestsCount: number;
  location: ApiLocation;
  specialRequirements: string;
  totalPrice: number;
  payment: { status: 'unpaid' | 'paid' | 'refunded'; isMock: true };
  status: ApiBookingStatus;
  statusHistory: Array<{ status: ApiBookingStatus; changedAt: string; changedBy: string; note?: string }>;
  createdAt: string;
}

export type CreateApiBooking = Omit<ApiBooking, 'id'>;
export type UpdateApiBooking = Partial<Pick<ApiBooking, 'status' | 'statusHistory' | 'payment'>>;
