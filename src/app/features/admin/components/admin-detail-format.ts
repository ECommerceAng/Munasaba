/** Plain text only: Angular escapes values when displaying these descriptions. */
export function formatAdminDetail(value: unknown, depth = 0): string {
  if (value === null || value === undefined || value === '') return 'Not provided';
  if (depth > 8) return 'Details unavailable';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string') {
    if (!value.trim() || /invalid faker method/i.test(value)) return 'Not provided';
    if (/^\s*[\[{]/.test(value)) {
      try { return formatAdminDetail(JSON.parse(value), depth + 1); } catch { /* Keep ordinary text. */ }
    }
    return value;
  }
  if (Array.isArray(value)) {
    if (!value.length) return 'None listed';
    if (value.every(item => item === null || typeof item !== 'object')) return value.map(item => formatAdminDetail(item, depth + 1)).join(' · ');
    return value.map((item, index) => `${index + 1}. ${formatAdminDetail(item, depth + 1)}`).join('\n\n');
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value).filter(([, item]) => item !== null && item !== undefined && item !== '' && !(Array.isArray(item) && !item.length));
    if (!entries.length) return 'Not provided';
    return entries.map(([key, item]) => {
      const label = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ').replace(/^./, char => char.toUpperCase());
      return `${label}: ${formatAdminDetail(item, depth + 1)}`;
    }).join('\n');
  }
  return String(value);
}
