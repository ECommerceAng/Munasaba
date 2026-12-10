import type { Rental, RentalPaymentPhase } from './rental-api.models';

export function lateFeeFor(rental: Rental): number {
  const entry = [...rental.statusHistory].reverse().find(({ status }) => status === 'returned');
  const lateFee = entry?.['lateFee'];
  return typeof lateFee === 'number' ? lateFee : 0;
}

export function rentalPaymentSummary(rental: Rental) {
  const closed = ['cancelled','rejected'].includes(rental.rentalStatus);
  const initialPaid = rental.payment.status === 'paid';
  // Older paid records only stored the payment status.
  const paid = initialPaid ? rental.payment.paidAmount ?? rental.totalPrice - lateFeeFor(rental) : 0;
  const depositApplied = rental.payment.depositApplied ?? 0;
  const depositRefunded = rental.payment.depositRefunded ?? 0;
  const outstanding = closed ? 0 : Math.max(0, Math.round((rental.totalPrice - paid - depositApplied) * 1000) / 1000);
  let action: RentalPaymentPhase | null = null;
  if (rental.rentalStatus === 'approved' && !initialPaid) action = 'initial';
  if (rental.rentalStatus === 'returned' && initialPaid && outstanding > 0) action = 'late';
  return { initialPaid, paid, outstanding, depositApplied, depositRefunded, action };
}
