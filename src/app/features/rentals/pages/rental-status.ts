const labels: Record<string, string> = {
  pending: 'Pending company approval',
  approved: 'Approved',
  rejected: 'Rejected',
  delivered: 'Delivered',
  returned: 'Returned',
  cancelled: 'Cancelled',
};

export function rentalStatusLabel(status: string): string {
  return labels[status] ?? status;
}
