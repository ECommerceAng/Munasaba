export interface TeamUser {
  id: string;
  firebaseUid: string;
  fullName: string;
  email: string;
  role: 'customer' | 'equipmentOwner' | 'serviceProvider' | 'admin';
  status: 'active' | 'pending' | 'rejected' | 'suspended';
}

export interface TeamCompany {
  id: string;
  ownerId: string;
  name: string;
  businessType: 'equipmentOwner' | 'serviceProvider' | 'both';
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
}

export interface TeamCategory {
  id: string;
  name: string;
  nameAr: string;
  slug: string;
  description: string;
  type: 'product' | 'service' | 'venue' | 'catering' | 'package';
  parentId: string | null;
  isActive: boolean;
  sortOrder: number;
}

export interface TeamEvent {
  id: string;
  userId: string;
  name: string;
  eventType: string;
  startDate: string;
  endDate: string;
  location: Record<string, unknown>;
  guestsCount: number;
  status: 'draft' | 'planning' | 'confirmed' | 'completed' | 'cancelled';
  schedule?: { id?: string; title?: string; startTime: string; endTime: string }[];
}
