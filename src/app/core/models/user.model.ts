export type UserRole = 'customer' | 'equipmentOwner' | 'serviceProvider' | 'admin';
export type UserStatus = 'active' | 'pending' | 'approved' | 'rejected' | 'suspended';

/** Roles a person can pick when registering (admin is never selectable). */
export type RegisterRole = Exclude<UserRole, 'admin'>;

/** Supplier roles = can use the seller dashboard once approved. */
export const SUPPLIER_ROLES: UserRole[] = ['equipmentOwner', 'serviceProvider'];

export interface Address {
  [key: string]: unknown;
}

export interface AppUser {
  id: string; // MockAPI id
  firebaseUid: string;
  fullName: string;
  email: string;
  phone: string;
  avatar: string;
  role: UserRole;
  status: UserStatus;
  addresses: Address[];
  wishlist: unknown[];
  cart: unknown[];
  preferences: { language: string; currency: string };
  createdAt: string;
}

export interface Company {
  id: string;
  ownerId: string; // users.id
  name: string;
  businessType: string;
  description: string;
  logo: string;
  coverImage: string;
  email: string;
  phone: string;
  location: Record<string, unknown>;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  documents: unknown[];
  gallery: unknown[];
  businessHours: Record<string, unknown>;
  rejectionReason: string;
  createdAt: string;
}
