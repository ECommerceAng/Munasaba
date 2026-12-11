export type UserRole = 'customer' | 'equipmentOwner' | 'serviceProvider' | 'admin';
export type UserStatus = 'active' | 'pending' | 'approved' | 'rejected' | 'suspended';

/** Roles a person can pick when registering (admin is never selectable). */
export type RegisterRole = Exclude<UserRole, 'admin'>;

/** Supplier roles = can use the seller dashboard once approved. */
export const SUPPLIER_ROLES: UserRole[] = ['equipmentOwner', 'serviceProvider'];

export interface Address {
  id: string;
  label: string; // e.g. Home, Work
  city: string;
  street: string;
  details: string; // building, floor, notes
  phone: string;
  isDefault: boolean;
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
  /** true after the user entered the 6-digit email code */
  emailVerified?: boolean;
  /** 128 numbers from face-api.js (NOT a photo). Empty/missing = face login off. */
  faceDescriptor?: number[];
  /** WebAuthn (fingerprint / Windows Hello) credential ids. */
  biometricCredentials?: { id: string; device: string; createdAt: string }[];
}

export interface Company {
  id: string;
  ownerId: string; // users.id
  name: string;
  businessType: 'equipmentOwner' | 'serviceProvider' | string;
  description: string;
  logo: string;
  coverImage: string;
  email: string;
  phone: string;
  location: { city?: string; address?: string; [key: string]: unknown };
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  documents: unknown[];
  gallery: string[]; // image URLs
  businessHours: { open?: string; close?: string };
  rejectionReason: string | null;
  createdAt: string;
}
