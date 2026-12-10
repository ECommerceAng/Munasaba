// Shape of one record in the MockAPI `events` resource (Eventora guide, 25 fields).

export type EventStatus = 'draft' | 'planning' | 'confirmed' | 'completed' | 'cancelled';
export type RequirementStatus = 'planned' | 'linked' | 'done';
export interface EventTeamMember {userId:string;name:string;role:'planner'|'coordinator'|'finance';status:'invited'|'accepted';}
export interface EventTask {id:string;title:string;assigneeId:string|null;done:boolean;/** yyyy-mm-dd, optional */dueDate?:string;}
export function eventTasks(event:EventItem):EventTask[]{return (Array.isArray(event.tasks)?event.tasks:[]).filter((t):t is EventTask=>!!t&&typeof t==='object'&&typeof (t as EventTask).id==='string'&&typeof (t as EventTask).title==='string');}
/** Internal team message on an event (brief #26). */
export interface EventMessage {id:string;userId:string;name:string;text:string;createdAt:string;}
export function eventMessages(event:EventItem):EventMessage[]{return (Array.isArray(event.messages)?event.messages:[]).filter((m):m is EventMessage=>!!m&&typeof m==='object'&&typeof (m as EventMessage).id==='string'&&typeof (m as EventMessage).text==='string');}
export function eventMembers(event:EventItem):EventTeamMember[]{return (Array.isArray(event.teamMembers)?event.teamMembers:[]).filter((m):m is EventTeamMember=>!!m&&typeof m==='object'&&typeof (m as EventTeamMember).userId==='string'&&['planner','coordinator','finance'].includes((m as EventTeamMember).role)&&['invited','accepted'].includes((m as EventTeamMember).status));}
export function eventAccess(event:EventItem,userId:string){return event.userId===userId?'owner':eventMembers(event).find(m=>m.userId===userId&&m.status==='accepted')?.role;}

export interface EventRequirement {
  id: string;
  name: string;
  quantity: number;
  /** products.id once the item is linked to a real product, otherwise null. */
  productId: string | null;
  /** services.id (service, venue or catering) once linked; missing on older records. */
  serviceId?: string | null;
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
  /** Team messages; older events may not have the field. */
  messages?: EventMessage[];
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
    messages: [],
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
  companyId: string;
  name: string;
  status: string;
  offerType: 'sale' | 'rent' | 'both';
  salePrice: number;
  dailyRentalPrice: number;
  totalQuantity: number;
}

/** services (member 05): services, venues and catering share one resource. */
export interface ServiceSummary {
  id: string;
  companyId: string;
  name: string;
  type: 'service' | 'venue' | 'catering';
  price: number;
  pricingType: string;
  status: string;
}

/** companies (member 01) */
export interface CompanySummary {
  id: string;
  name: string;
}

/** orders (member 03) */
export interface OrderSummary {
  id: string;
  orderNumber: string;
  eventId: string;
  totalPrice: number;
  orderStatus: string;
  deliveryDate: string;
  createdAt?: string;
  userId?: string;
  payment?: {status:string};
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
  userId?: string;
  securityDeposit?: number;
  payment?: {status:string; paidAmount?:number; depositRefunded?:number};
}

/** aiSessions (member 06): one saved AI result (Eventora guide, 21 fields). */
export interface AiSession {
  id: string;
  userId: string;
  eventId: string | null;
  featureType: string;
  title: string;
  input: object;
  output: object;
  messages: { role: string; content: string }[];
  recommendations: { type: string; id: string }[];
  processingMethod: 'local-algorithm' | 'local-model' | 'remote-model';
  modelName: string | null;
  status: 'completed' | 'failed';
  createdAt: string;
  updatedAt: string;
  provider: 'ollama' | 'angular' | 'nvidia';
  promptVersion: string | null;
  processingTimeMs: number | null;
  dataReferences: { resource: string; id: string }[];
  analyzedAt: string | null;
  validationStatus: 'notChecked' | 'validated' | 'invalid';
  errorMessage: string | null;
}

/** Full aiSessions record with empty defaults (MockAPI fills missing fields with junk). */
export function newAiSession(
  fields: Pick<AiSession, 'userId' | 'eventId' | 'featureType' | 'title' | 'input' | 'output'> &
    Partial<AiSession>,
): Omit<AiSession, 'id'> {
  const now = new Date().toISOString();
  return {
    messages: [],
    recommendations: [],
    processingMethod: 'remote-model',
    modelName: null,
    status: 'completed',
    createdAt: now,
    updatedAt: now,
    provider: 'nvidia',
    promptVersion: null,
    processingTimeMs: null,
    dataReferences: [],
    analyzedAt: now,
    validationStatus: 'validated',
    errorMessage: null,
    ...fields,
  };
}
