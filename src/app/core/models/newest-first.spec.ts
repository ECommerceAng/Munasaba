import { newestFirst } from './newest-first';

describe('Newest record ordering', () => {
  it('uses numeric MockAPI insertion order despite random seeded dates and leaves the source unchanged', () => {
    const records = [
      { id: '9', createdAt: '2099-01-01' },
      { id: '10', createdAt: '2025-01-01' },
      { id: '2', createdAt: '2030-01-01' },
    ];
    expect(newestFirst(records).map((r) => r.id)).toEqual(['10', '9', '2']);
    expect(records.map((r) => r.id)).toEqual(['9', '10', '2']);
  });
  it('sorts UUID and mixed-source records by valid creation dates and puts missing or invalid dates last', () => {
    expect(
      newestFirst([
        { id: 'old', createdAt: '2025-01-01' },
        { id: 'invalid', createdAt: 'invalid' },
        { id: 'recent', createdAt: '2026-12-11' },
        { id: 'dated', date: '2026-10-01' },
        { id: 'missing' },
      ]).map((r) => r.id),
    ).toEqual(['recent', 'dated', 'old', 'invalid', 'missing']);
  });
  it('preserves equal-date rows and does not change objects or remove records', () => {
    const rows = [
      { name: 'first', date: '2026-12-11' },
      { name: 'second', date: '2026-12-11' },
    ];
    expect(newestFirst(rows)).toEqual(rows);
    expect(newestFirst(rows)[0]).toBe(rows[0]);
    expect(newestFirst([])).toEqual([]);
  });
});
