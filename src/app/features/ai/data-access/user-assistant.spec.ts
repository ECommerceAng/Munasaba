import { parseUserAssistant, userAssistantPrompt } from './user-assistant';

const today = '2026-12-10';

describe('parseUserAssistant', () => {
  it('keeps each role to its own actions', () => {
    expect(
      parseUserAssistant(
        { action: 'set-status', entity: 'order', target: 'ORD-1', status: 'shipped' },
        'customer',
        today,
      ),
    ).toEqual({ kind: 'none', reply: 'A order can be set to: cancelled.' });
    expect(
      parseUserAssistant({ action: 'create-event', event: {} }, 'serviceProvider', today).kind,
    ).toBe('none');
    expect(
      parseUserAssistant({ action: 'find', entity: 'event' }, 'equipmentOwner', today).kind,
    ).toBe('none');
    expect(
      parseUserAssistant(
        { action: 'set-status', entity: 'bookings', target: 'Hall', status: 'confirmed' },
        'serviceProvider',
        today,
      ),
    ).toEqual({
      kind: 'set-status',
      entity: 'booking',
      target: 'Hall',
      status: 'confirmed',
      note: '',
    });
  });

  it('validates a new event and fills the end date', () => {
    const event = {
      name: 'Sara & Omar',
      eventType: 'wedding',
      startDate: '2027-05-20',
      city: 'Amman',
      guestsCount: '150',
      budget: 9000,
    };
    expect(parseUserAssistant({ action: 'create-event', event }, 'customer', today)).toEqual({
      kind: 'create-event',
      event: { ...event, guestsCount: 150, endDate: '2027-05-20', description: '' },
    });
    expect(
      parseUserAssistant(
        { action: 'create-event', event: { ...event, startDate: '2020-01-01' } },
        'customer',
        today,
      ).kind,
    ).toBe('none');
    expect(
      parseUserAssistant(
        { action: 'create-event', event: { ...event, eventType: 'party time' } },
        'customer',
        today,
      ),
    ).toEqual({ kind: 'none', reply: expect.stringContaining('type (') });
  });

  it('filters product edits to known fields and rejects bad values', () => {
    expect(
      parseUserAssistant(
        {
          action: 'update',
          entity: 'product',
          target: 'Chair',
          changes: { salePrice: '12', companyId: '9' },
        },
        'equipmentOwner',
        today,
      ),
    ).toEqual({ kind: 'update', entity: 'product', target: 'Chair', changes: { salePrice: 12 } });
    expect(
      parseUserAssistant(
        { action: 'update', entity: 'product', target: 'Chair', changes: { quantity: -3 } },
        'equipmentOwner',
        today,
      ).kind,
    ).toBe('none');
  });

  it('checks quotes, cart quantities and expiry dates', () => {
    expect(
      parseUserAssistant(
        {
          action: 'quote',
          target: 'Tent',
          unitPrice: 40,
          deliveryFee: 10,
          expiresOn: '2026-01-01',
        },
        'equipmentOwner',
        today,
      ).kind,
    ).toBe('none');
    expect(
      parseUserAssistant(
        { action: 'add-to-cart', product: 'Chair', quantity: 0 },
        'customer',
        today,
      ).kind,
    ).toBe('none');
    expect(
      parseUserAssistant(
        { action: 'add-to-cart', product: 'Chair', quantity: 2 },
        'customer',
        today,
      ),
    ).toEqual({ kind: 'add-to-cart', product: 'Chair', quantity: 2, event: '' });
  });

  it('lists only the role actions in the prompt', () => {
    const provider = userAssistantPrompt('serviceProvider', today);
    expect(provider).not.toContain('create-event');
    expect(provider).not.toContain('add-to-cart');
    expect(userAssistantPrompt('customer', today)).toContain('create-event');
  });
});

describe('parseUserAssistant search cleanup', () => {
  it('moves a status word from the search to the status, and strips # from targets', () => {
    expect(
      parseUserAssistant(
        { action: 'find', entity: 'booking', search: 'Pending' },
        'serviceProvider',
        '2026-12-10',
      ),
    ).toEqual({ kind: 'find', entity: 'booking', status: 'pending', search: '' });
    expect(
      parseUserAssistant(
        { action: 'set-status', entity: 'rental', target: '#5', status: 'returned', note: 'x' },
        'equipmentOwner',
        '2026-12-10',
      ),
    ).toEqual({ kind: 'set-status', entity: 'rental', target: '5', status: 'returned', note: '' });
  });
});
