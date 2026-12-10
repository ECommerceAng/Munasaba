import type { AvailabilityBlock } from '../../rentals/data-access/rental-api.models';
import { ApiBooking } from './member-five-api.contract';

export function bookingConflict(
  bookings: ApiBooking[],
  request: Pick<ApiBooking, 'serviceId' | 'bookingDate' | 'startTime' | 'endTime'>,
  excludeId = '',
): boolean {
  return bookings.some(
    (b) =>
      b.id !== excludeId &&
      b.serviceId === request.serviceId &&
      b.bookingDate === request.bookingDate &&
      ['pending', 'confirmed', 'in-progress', 'completed'].includes(b.status) &&
      b.startTime < request.endTime &&
      request.startTime < b.endTime,
  );
}

export function serviceBlocked(
  blocks: AvailabilityBlock[],
  request: Pick<ApiBooking, 'serviceId' | 'bookingDate' | 'startTime' | 'endTime'>,
): boolean {
  const start = `${request.bookingDate}T${request.startTime}`;
  const end = `${request.bookingDate}T${request.endTime}`;
  return blocks.some((block) => {
    if (
      block.status !== 'active' ||
      block.resourceType === 'product' ||
      block.resourceId !== request.serviceId
    )
      return false;
    const from = `${block.startDate}T${block.startTime || '00:00'}`;
    const until = `${block.endDate}T${block.endTime || (block.startDate === block.endDate ? '24:00' : '00:00')}`;
    return from < end && start < until;
  });
}
