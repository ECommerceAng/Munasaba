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

export function rentalStatusTone(status: string): string {
  switch (status) {
    case 'pending': return 'warning';
    case 'delivered':
    case 'returned': return 'info';
    case 'rejected':
    case 'cancelled': return 'danger';
    default: return '';
  }
}
