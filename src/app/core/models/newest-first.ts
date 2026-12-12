/** MockAPI numeric IDs reflect insertion order, even when Faker createdAt dates are random. */
export function newestFirst<T>(items: readonly T[]): T[] {
  const records = items.map((item, index) => {
    const record = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const id = String(record['id'] ?? '');
    const numericId = /^\d+$/.test(id) && Number.isSafeInteger(Number(id)) ? Number(id) : null;
    const date =
      [record['createdAt'], record['created_at'], record['date'], record['at']]
        .map((value) => (typeof value === 'string' ? Date.parse(value) : NaN))
        .find(Number.isFinite) ?? 0;
    return { item, index, numericId, date };
  });
  const sequential = records.every((row) => row.numericId !== null);
  return records
    .sort(
      (a, b) =>
        (sequential ? b.numericId! - a.numericId! : b.date - a.date) ||
        (a.numericId !== null && b.numericId !== null ? b.numericId - a.numericId : 0) ||
        a.index - b.index,
    )
    .map((row) => row.item);
}
