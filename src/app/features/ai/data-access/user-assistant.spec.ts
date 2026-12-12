import { cartQuantityFollowup, parseUserAssistant, userAssistantPrompt } from './user-assistant';

const today = '2026-12-10';

describe('Cart quantity requests', () => {
  it('recognizes the exact reported named quantity request', () => {
    expect(cartQuantityFollowup('update Apex Round Table Quantity to 5')).toEqual({
      kind: 'update-cart', product: 'apex round table', quantity: 5, operation: 'set', event: '',
    });
  });
  it('interprets customer product quantity edits as cart edits while keeping inventory edits seller-only', () => {
    const response = { action: 'update', entity: 'product', target: 'Apex Round Table', changes: { quantity: 5 } };
    expect(parseUserAssistant(response, 'customer', today)).toMatchObject({ kind: 'update-cart', quantity: 5, operation: 'set' });
    expect(parseUserAssistant(response, 'equipmentOwner', today)).toMatchObject({ kind: 'update', entity: 'product' });
    expect(parseUserAssistant({ ...response, changes: { salePrice: 5 } }, 'customer', today).kind).toBe('none');
  });
  it.each(['make it 5', 'increase the quantity to 5', 'خلي العدد 5', 'زيد العدد ل 5', 'زيد العدد لـ٥'])('sets the total for %s', request => {
    expect(cartQuantityFollowup(request)).toMatchObject({ kind: 'update-cart', operation: 'set', quantity: 5 });
  });
  it.each(['add 5 more', 'increase it by 5', 'زيده 5'])('adds units for %s', request => {
    expect(cartQuantityFollowup(request)).toMatchObject({ kind: 'update-cart', operation: 'increase', quantity: 5 });
  });
  it.each(['make it 0', 'خليه -5', 'make it 1.5'])('rejects invalid units for %s', request => {
    expect(cartQuantityFollowup(request)?.kind).toBe('none');
  });
  it('does not capture unrelated event or seller stock requests', () => {
    expect(cartQuantityFollowup('change event guests to 5')).toBeNull();
    expect(parseUserAssistant({ action: 'update-cart', quantity: 5, operation: 'set' }, 'equipmentOwner', today).kind).toBe('none');
  });
});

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

describe('shopping actions', () => {
  it('turns needs into a validated shop action for customers only', () => {
    const raw = {
      action: 'shop',
      needs: [
        { item: 'chairs', keywords: ['chair', 'كرسي'], quantity: 100, type: 'product', maxPrice: 5 },
        { item: 'photographer', keywords: ['photo'], quantity: '1', type: 'person?' },
        { item: '' },
      ],
      budget: 3000,
      event: 'Wedding',
    };
    expect(parseUserAssistant(raw, 'customer', today)).toEqual({
      kind: 'shop',
      needs: [
        { item: 'chairs', keywords: ['chair', 'كرسي'], quantity: 100, type: 'product', maxPrice: 5 },
        { item: 'photographer', keywords: ['photo'], quantity: 1, type: 'any', maxPrice: 0 },
      ],
      budget: 3000,
      event: 'Wedding',
    });
    expect(parseUserAssistant(raw, 'equipmentOwner', today).kind).toBe('none');
    expect(parseUserAssistant({ action: 'shop', needs: [] }, 'customer', today).kind).toBe('none');
  });
  it('parses requirement, remove and checkout actions', () => {
    expect(parseUserAssistant({ action: 'add-requirement', item: '20 Tent', quantity: 2 }, 'customer', today)).toEqual({
      kind: 'add-requirement', item: 'Tent', quantity: 2, event: '',
    });
    expect(parseUserAssistant({ action: 'remove-from-cart', product: 'Chair' }, 'customer', today)).toMatchObject({ kind: 'remove-from-cart', product: 'Chair' });
    expect(parseUserAssistant({ action: 'checkout' }, 'customer', today)).toEqual({ kind: 'checkout' });
    expect(parseUserAssistant({ action: 'checkout' }, 'serviceProvider', today).kind).toBe('none');
    expect(userAssistantPrompt('customer', today)).toContain('"action":"shop"');
    expect(userAssistantPrompt('equipmentOwner', today)).not.toContain('"action":"shop"');
  });
});
