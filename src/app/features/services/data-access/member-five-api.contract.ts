/**
 * Member 5 API contract (backend endpoints are not present in this Angular repo).
 *
 * Offerings API
 *   GET    /api/offerings?type=service|venue|catering&search=&city=&category=&minPrice=&maxPrice=&minRating=&guests=&sort=
 *   GET    /api/offerings/:id
 *   POST   /api/seller/offerings
 *   PATCH  /api/seller/offerings/:id
 *   DELETE /api/seller/offerings/:id
 *   Query filters: type, search, city, category, minPrice, maxPrice, minRating, guests, sort.
 *   Body: CreateOfferingInput / Offering. Response: Offering. The response includes
 *   id, type, title, subtitle, description, category, companyId/companyName, city/area,
 *   priceFrom/priceUnit, rating/reviewCount, capacity or minimumGuests, duration,
 *   amenities, images, packages, featured, and active.
 *
 * Bookings API
 *   POST  /api/bookings
 *   GET   /api/bookings/mine?status=&page=&pageSize=
 *   GET   /api/seller/bookings?status=&from=&to=&page=&pageSize=
 *   PATCH /api/seller/bookings/:id/status
 *   Body: CreateBookingInput or BookingStatusUpdate. Response: Booking.
 *   Create payload fields: offeringId, eventDate, eventTime, eventType, guestCount,
 *   location, packageId, customerName, customerEmail, phone, notes.
 *   Booking response fields also include company/offering labels, packageName,
 *   estimatedTotal, currency, status, and createdAt.
 *
 * Authentication, company identity/approval, catalog categories, and cross-domain
 * availability remain owned by their respective team members. Availability must be
 * confirmed against the shared calendar before a backend accepts a booking. Seller endpoints
 * must use the shared authenticated account; a UI check is not authorization.
 */
export const MEMBER_FIVE_API = {
  offerings: '/api/offerings',
  sellerOfferings: '/api/seller/offerings',
  bookings: '/api/bookings',
  myBookings: '/api/bookings/mine',
  sellerBookings: '/api/seller/bookings',
} as const;
