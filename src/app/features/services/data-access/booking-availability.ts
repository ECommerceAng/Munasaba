import type { AvailabilityBlock } from '../../rentals/data-access/rental-api.models';
import { ApiBooking } from './member-five-api.contract';

export function bookingConflict(
  bookings: ApiBooking[],
  request: Pick<ApiBooking, 'serviceId' | 'bookingDate' | 'startTime' | 'endTime'>,
  excludeId = '',
): boolean {
  const toMinutes = (time: string): number | null => {
    const match = /^(\d{2}):(\d{2})$/.exec(time ?? '');
    if (!match) return null;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
  };
  const requestedStart = toMinutes(request.startTime);
  const requestedEnd = toMinutes(request.endTime);

  return bookings.some(
    (booking) => {
      if (
        booking.id === excludeId ||
        booking.serviceId !== request.serviceId ||
        booking.bookingDate !== request.bookingDate ||
        !['pending', 'confirmed', 'in-progress', 'completed'].includes(booking.status)
      ) {
        return false;
      }

      const existingStart = toMinutes(booking.startTime);
      const existingEnd = toMinutes(booking.endTime);
      // Older bookings without valid times are treated as all-day reservations.
      if (
        requestedStart === null || requestedEnd === null ||
        existingStart === null || existingEnd === null
      ) {
        return true;
      }

      return requestedStart < existingEnd && requestedEnd > existingStart;
    },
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
