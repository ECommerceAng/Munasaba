import { readableName, recordName } from './display-name';

describe('Human-readable cycle names', () => {
  it('uses package and offering names before technical references', () => {
    expect(recordName({ id: '1', bookingNumber: 'BKG-abc', packageSnapshot: { name: 'Wedding dinner' } })).toBe('Wedding dinner');
    expect(recordName({ id: '2', offeringTitle: 'Garden Hall', serviceId: '123' })).toBe('Garden Hall');
  });
  it('uses product snapshots when the current listing no longer exists', () => {
    expect(recordName({ rentalNumber: 'RNT-abc', items: [{ productId: '72', productName: 'Wooden chair' }, { productId: '73', productName: 'Round table' }] })).toBe('Wooden chair · Round table');
  });
  it('does not fall back to identifiers or fabricate a missing name', () => {
    for (const name of ['72', 'Company 6', 'RNT-abc', '95ce1ad6-b8d1-4047-a87f-797e1b4494e4']) expect(readableName(name)).toBe('');
    expect(recordName({ name: '72', productId: '72' }, 'Product unavailable')).toBe('Product unavailable');
    expect(recordName({ companyId: '6' }, 'Company unavailable')).toBe('Company unavailable');
  });
  it('keeps names and transaction records unchanged', () => {
    const record = { id: '72', name: 'Munasaba 2026', companyId: '6' };
    expect(recordName(record)).toBe('Munasaba 2026');
    expect(record).toEqual({ id: '72', name: 'Munasaba 2026', companyId: '6' });
  });
});
