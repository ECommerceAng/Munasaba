// Shape of one record in the MockAPI `events` resource (Eventora guide, 25 fields).

export type EventStatus = 'draft' | 'planning' | 'confirmed' | 'completed' | 'cancelled';
export type RequirementStatus = 'planned' | 'linked' | 'done';

export interface EventRequirement {
  id: string;
  name: string;
  quantity: number;
  /** products.id once the item is linked to a real product, otherwise null. */
  productId: string | null;
  status: RequirementStatus;
}

export interface EventItem {
  id: string;
  /** users.id of the event owner. */
  userId: string;
  name: string;
  eventType: string;
  description: string;
  /** yyyy-mm-dd */
  startDate: string;
  /** yyyy-mm-dd */
  endDate: string;
  location: { city: string; address?: string };
  venueImage: string;
  guestsCount: number;
  budget: number;
  budgetPlan: Record<string, number>;
  requirements: EventRequirement[];
  schedule: { id: string; title: string; startTime: string; endTime: string }[];
  tasks: unknown[];
  teamMembers: unknown[];
  layout: object;
  risks: unknown[];
  sustainabilityPlan: object;
  status: EventStatus;
  feedback: object;
  /** ISO 8601 */
  createdAt: string;
  venueDimensions: { lengthM: number; widthM: number; heightM: number } | null;
  preferredStyle: string | null;
  layoutPreferences: object;
}

/** Shown when the signed-in user has no record in the users API. */
export const NO_PROFILE =
  'Your profile is not set up yet. Please contact support or register again.';

export const EVENT_TYPES = [
  'conference',
  'wedding',
  'exhibition',
  'birthday',
  'graduation',
  'meeting',
  'other',
];
export const EVENT_STATUSES: EventStatus[] = [
  'draft',
  'planning',
  'confirmed',
  'completed',
  'cancelled',
];

/**
 * Full record with empty defaults.
 * MockAPI fills any field you leave out with fake data ("title 1", random numbers),
 * so a create must always send every field.
 */
export function newEvent(userId: string): Omit<EventItem, 'id'> {
  return {
    userId,
    name: '',
    eventType: '',
    description: '',
    startDate: '',
    endDate: '',
    location: { city: '' },
    venueImage: '',
    guestsCount: 1,
    budget: 0,
    budgetPlan: {},
    requirements: [],
    schedule: [],
    tasks: [],
    teamMembers: [],
    layout: {},
    risks: [],
    sustainabilityPlan: {},
    status: 'draft',
    feedback: {},
    createdAt: new Date().toISOString(),
    venueDimensions: null,
    preferredStyle: null,
    layoutPreferences: {},
  };
}

// Records owned by other members' APIs. Only the fields the event pages show.

/** products (member 02) */
export interface ProductSummary {
  id: string;
  name: string;
  offerType: 'sale' | 'rent' | 'both';
  salePrice: number;
  dailyRentalPrice: number;
  totalQuantity: number;
}

/** orders (member 03) */
export interface OrderSummary {
  id: string;
  orderNumber: string;
  eventId: string;
  totalPrice: number;
  orderStatus: string;
  deliveryDate: string;
}

/** rentals (member 04) */
export interface RentalSummary {
  id: string;
  rentalNumber: string;
  eventId: string;
  startDate: string;
  endDate: string;
  totalPrice: number;
  rentalStatus: string;
}
