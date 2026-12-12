/** Display names only; identifiers remain on the record for routing and API writes. */
export function readableName(value: unknown): string {
  if (typeof value !== 'string') return '';
  const name = value.trim();
  if (!name || /^\d+$/.test(name) || /^(?:ORD|RNT|RFQ|BKG|EVT|MNS)[-:]/i.test(name) ||
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(name) ||
      /^[0-9a-f]{20,}$/i.test(name) || /^(?:Product|Service|Company|Customer|Event)\s*#?\s*\d+$/i.test(name)) return '';
  return name;
}

export function recordName(value: unknown, fallback = 'Details unavailable'): string {
  if (typeof value === 'string') return readableName(value) || fallback;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fallback;
  const record = value as Record<string, unknown>;
  for (const field of ['packageName', 'offeringTitle', 'productName', 'title', 'name']) {
    const name = readableName(record[field]);
    if (name) return name;
  }
  const packageSnapshot = record['packageSnapshot'];
  if (packageSnapshot && typeof packageSnapshot === 'object') {
    const name = readableName((packageSnapshot as Record<string, unknown>)['name']);
    if (name) return name;
  }
  if (Array.isArray(record['items'])) {
    const names = record['items'].map(item => recordName(item, '')).filter(Boolean);
    if (names.length) return [...new Set(names)].join(' · ');
  }
  return fallback;
}
