export interface ProductRfq {
  id: string;
  userId: string;
  companyId: string;
  productId: string;
  productName: string;
  eventId: string | null;
  quantity: number;
  requirements: string;
  createdAt: string;
  status: 'pending' | 'quoted' | 'accepted' | 'rejected' | 'cancelled';
  quote?: { unitPrice: number; deliveryFee: number; expiresOn: string; note: string };
}
