export interface Product {
  id?: string;
  createdAt?: string;
  clientRequestId?: string;
  status?: 'active' | 'draft' | 'suspended';
  reservedQuantity?: number;
  stockVerified?: boolean;
  companyId?: string;
  categoryId?: string;
  name: string;
  company: string;
  category: string;
  location: string;
  description: string;
  imageUrl: string;
  images?: string[] | string;
  salePrice: number;
  dailyRentalPrice: number;
  weeklyRentalPrice: number;
  quantity: number;
  totalQuantity?: number;
  soldQuantity?: number;
  rentedQuantity?: number;
  securityDeposit?: number;
  rentalTerms?: Record<string, unknown> | string;
  specifications?: Record<string, unknown> | string;
  material?: string;
  dimensions?: Record<string, unknown> | string;
  deliveryFee?: number;
  availabilityStart?: string;
  availabilityEnd?: string;
  condition: string;
  rating: number;
  offerType: 'sale' | 'rent';
}

export interface ProductReview {
  id?: string;
  userId?: string;
  targetId?: string;
  companyId?: string;
  type?: 'review' | 'reply';
  parentId?: string | null;
  likedBy?: string[];
  status?: string;
  createdAt?: string;
  productId?: string;
  productName?: string;
  targetType?: 'product' | 'service' | 'company';
  targetName?: string;
  parentReviewId?: string;
  customerName: string;
  rating: number;
  comment: string;
  date: string;
  customerId?: string;
  liked?: boolean;
  likes?: number;
}

export interface WishlistItem {
  id?: string;
  productId: string;
  productName: string;
  customerId: string;
}

export interface MarketplaceService { id?: string; companyId?: string; categoryId?: string; pricingType?: 'fixed'|'perPerson'|'perHour'|'perDay'; type?: 'service'|'venue'|'catering'|'package'; name: string; company: string; category: string; location: string; description: string; price: number; }
export interface MarketplaceCompany { id?: string; name: string; category: string; location: string; description: string; }
export interface ProductCategory { id?: string; name: string; nameAr?: string; type?: string; isActive?: boolean; }

export function getProductImage(product: Product): string {
  const image = Array.isArray(product.images) ? product.images[0] : product.images;
  return image || product.imageUrl || 'https://placehold.co/600x400?text=Eventora';
}

const quantityFields = ['quantity', 'totalQuantity', 'soldQuantity', 'rentedQuantity'] as const;

export function hasProductName(product: Product): boolean {
  return typeof product.name === 'string' && product.name.trim().length > 0;
}

export function wholeQuantity(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(number))) : 0;
}

export function normalizeProductQuantities(product: Product): Product {
  const soldQuantity = wholeQuantity(product.soldQuantity);
  const rentedQuantity = wholeQuantity(product.rentedQuantity);
  const recordedAvailable = wholeQuantity(product.quantity);
  const totalQuantity = product.totalQuantity == null ? recordedAvailable + soldQuantity + rentedQuantity : wholeQuantity(product.totalQuantity);
  return { ...product, soldQuantity, rentedQuantity, totalQuantity,
    quantity: Math.max(0, totalQuantity - soldQuantity - rentedQuantity - wholeQuantity(product.reservedQuantity)) };
}

export function hasWholeProductQuantities(product: Product): boolean {
  return quantityFields.every((field) => product[field] == null ||
    (Number.isSafeInteger(Number(product[field])) && Number(product[field]) >= 0));
}

export function newestProducts(products: Product[]): Product[] {
  // MockAPI assigns increasing numeric IDs; Faker-generated dates can be older than insertion.
  const hasSequentialIds = products.every((product) => /^\d+$/.test(product.id || '') && Number.isSafeInteger(Number(product.id)));
  return [...products].sort((a, b) => {
    if (hasSequentialIds) return Number(b.id) - Number(a.id);
    const dateA = Date.parse(a.createdAt || '') || 0;
    const dateB = Date.parse(b.createdAt || '') || 0;
    return dateB - dateA;
  });
}

export function getAverageProductRating(productId: string | undefined, reviews: ProductReview[], fallback?: number): number | null {
  if (!productId) return null;
  const ratings = reviews
    .filter((review) =>
      (review.targetId || review.productId) === productId &&
      review.targetType === 'product' &&
      review.type !== 'reply' &&
      !review.parentId &&
      !review.parentReviewId &&
      (review.status === undefined || review.status === 'visible'),
    )
    .map((review) => Number(review.rating))
    .filter((rating) => Number.isFinite(rating) && rating >= 1 && rating <= 5);

  if (ratings.length === 0) {
    const savedRating = Number(fallback);
    return Number.isFinite(savedRating) && savedRating >= 1 && savedRating <= 5 ? savedRating : null;
  }

  return Math.round((ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length) * 10) / 10;
}

/** Operational inspection notes are shown only in the company inventory workspace. */
export function publicSpecifications(value:Product['specifications']):Product['specifications'] {
  if (!value || typeof value !== 'object') return value;
  const {_inventoryTracking, ...publicValues}=value;return publicValues;
}
