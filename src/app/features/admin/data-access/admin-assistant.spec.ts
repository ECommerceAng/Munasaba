import { matchRecords, parseAssistant, slugify } from './admin-assistant';

describe('parseAssistant', () => {
  it('does not reinterpret a product as a user because a role was supplied', () => {
    expect(parseAssistant({ action: 'find', entity: 'products', role: 'customer' })).toMatchObject({ kind: 'find', entity: 'product', role: '' });
    expect(parseAssistant({ action: 'find', entity: 'companies' })).toMatchObject({ kind: 'find', entity: 'company' });
  });
  it('rejects silently replacing a requested provider with a customer', () => {
    expect(parseAssistant({ action: 'create-user', user: { fullName: 'Provider', email: 'provider@example.test', role: 'serviceProvider' } }).kind).toBe('none');
  });
  it('does not silently discard an invalid customer phone', () => {
    expect(parseAssistant({ action: 'create-user', user: { fullName: 'Customer', email: 'customer@example.test', phone: 'invalid' } }).kind).toBe('none');
  });
  it('accepts a status change only with an allowed status and a target', () => {
    expect(
      parseAssistant({
        action: 'set-status',
        entity: 'company',
        target: 'Gala Co',
        status: 'Suspended',
      }),
    ).toEqual({ kind: 'set-status', entity: 'company', target: 'Gala Co', status: 'suspended' });
    expect(
      parseAssistant({ action: 'set-status', entity: 'user', target: 'x', status: 'admin' }).kind,
    ).toBe('none');
    expect(parseAssistant({ action: 'set-status', entity: 'product', status: 'active' }).kind).toBe(
      'none',
    );
  });

  it('turns unknown actions such as changing roles into a reply', () => {
    expect(parseAssistant({ action: 'make-admin', entity: 'user', target: 'x' })).toMatchObject({
      kind: 'none',
    });
    expect(parseAssistant('nonsense')).toMatchObject({ kind: 'none' });
  });

  it('cleans a new category and makes a slug when the given one is invalid', () => {
    const r = parseAssistant({
      action: 'create-category',
      category: { name: 'Wedding Tents', slug: 'Bad Slug!', type: 'tent', sortOrder: -3 },
    });
    expect(r).toEqual({
      kind: 'create-category',
      category: {
        name: 'Wedding Tents',
        nameAr: '',
        slug: 'wedding-tents',
        description: '',
        type: 'product',
        isActive: true,
        sortOrder: 0,
      },
    });
    expect(slugify('  Sound & Light 2 ')).toBe('sound-light-2');
  });

  it('drops an unknown status from a search', () => {
    expect(parseAssistant({ action: 'find', entity: 'product', status: 'weird status!' })).toEqual({
      kind: 'find',
      entity: 'product',
      status: '',
      search: '',
      role: '',
    });
  });
});

describe('matchRecords', () => {
  const list = [
    { id: '1', name: 'Gala Events', email: 'gala@x.com' },
    { id: '12', name: 'Gala Rentals', email: 'rent@x.com' },
  ];
  const fields = (c: (typeof list)[number]) => [c.name, c.email];

  it('prefers an exact id, email or name over partial matches', () => {
    expect(matchRecords(list, '1', fields).map((c) => c.id)).toEqual(['1']);
    expect(matchRecords(list, 'RENT@x.com', fields).map((c) => c.id)).toEqual(['12']);
    expect(matchRecords(list, 'gala', fields).length).toBe(2);
    expect(matchRecords(list, '  ', fields)).toEqual([]);
  });
});

describe('parseAssistant create, update and delete', () => {
  it('accepts a customer without a UID and rejects an invalid email', () => {
    expect(
      parseAssistant({
        action: 'create-user',
        user: { fullName: 'Mohammad', email: 'abuomar@gmail.com' },
      }),
    ).toMatchObject({ kind: 'create-user' });
    expect(
      parseAssistant({
        action: 'create-user',
        user: { fullName: 'Mohammad', email: 'bad', firebaseUid: 'u1' },
      }),
    ).toMatchObject({ kind: 'none' });
    expect(
      parseAssistant({
        action: 'create-user',
        user: { fullName: 'Mohammad', email: 'AbuOmar@gmail.com', firebaseUid: 'u1' },
      }),
    ).toEqual({
      kind: 'create-user',
      user: { fullName: 'Mohammad', email: 'abuomar@gmail.com', phone: '' },
    });
  });

  it('keeps only editable fields and rejects invalid values', () => {
    expect(
      parseAssistant({
        action: 'update',
        entity: 'product',
        target: 'Chair',
        changes: { salePrice: '12.5', totalQuantity: 30, soldQuantity: 0, role: 'admin' },
      }),
    ).toEqual({
      kind: 'update',
      entity: 'product',
      target: 'Chair',
      changes: { salePrice: 12.5, totalQuantity: 30 },
    });
    expect(
      parseAssistant({
        action: 'update',
        entity: 'product',
        target: 'Chair',
        changes: { totalQuantity: -1 },
      }),
    ).toMatchObject({ kind: 'none' });
    expect(
      parseAssistant({ action: 'update', entity: 'user', target: 'x', changes: { role: 'admin' } }),
    ).toMatchObject({ kind: 'none' });
  });

  it('allows delete only for editable records and lists monitoring records', () => {
    expect(parseAssistant({ action: 'delete', entity: 'company', target: 'Gala' })).toEqual({
      kind: 'delete',
      entity: 'company',
      target: 'Gala',
    });
    expect(parseAssistant({ action: 'delete', entity: 'booking', target: 'B-1' }).kind).toBe(
      'none',
    );
    expect(
      parseAssistant({ action: 'find', entity: 'booking', status: 'confirmed' }),
    ).toMatchObject({
      kind: 'find',
      entity: 'booking',
      status: 'confirmed',
    });
  });

  it('asks for the missing company fields', () => {
    const r = parseAssistant({ action: 'create-company', company: { name: 'Gala' } });
    expect(r.kind === 'none' && r.reply).toContain('owner');
  });
});

describe('parseAssistant account kinds', () => {
  it('maps providers and sellers to user accounts with a role filter', () => {
    expect(
      parseAssistant({ action: 'find', entity: 'service provider', status: 'pending' }),
    ).toEqual({
      kind: 'find',
      entity: 'user',
      status: 'pending',
      search: '',
      role: 'service provider',
    });
    expect(
      parseAssistant({
        action: 'set-status',
        entity: 'provider',
        target: 'Ahmad',
        status: 'approved',
      }),
    ).toEqual({ kind: 'set-status', entity: 'user', target: 'Ahmad', status: 'approved', role: 'service provider' });
  });
});
