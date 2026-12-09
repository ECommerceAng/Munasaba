import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AdminServicesService } from './admin-services.service';
import { environment } from '../../../../environments/environment';

describe('AdminServicesService', () => {
  let service: AdminServicesService;
  let http: HttpTestingController;
  const base = `${environment.api.services}/services`;
  const bookings = `${environment.api.services}/bookings`;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AdminServicesService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('lists only services and venues without taking over catering', () => {
    let ids: string[] = [];
    service.list().subscribe((records) => ids = records.map((record) => record.id));
    http.expectOne(base).flush([{ id: '1', type: 'service' }, { id: '2', type: 'venue' }, { id: '3', type: 'catering' }]);
    expect(ids).toEqual(['1', '2']);
  });

  it.each(['service', 'venue'])('blocks deletion of a booked %s, including cancelled bookings', (type) => {
    let message = '';
    service.removeIfUnused('1').subscribe({ error: (error) => message = error.message });
    http.expectOne(`${base}/1`).flush({ id: '1', type });
    http.expectOne(bookings).flush([{ serviceId: 1, status: 'cancelled' }]);
    expect(message).toContain('cannot be deleted');
    http.expectNone((request) => request.method === 'DELETE');
  });

  it.each([
    { history: { invalid: true } }, { history: [{ serviceId: 'Invalid faker method - random.word' }] },
    { history: [{ serviceId: null }] }, { history: [{ serviceId: '' }] }, { history: [{ bookingNumber: 'missing service ID' }] },
  ])('blocks deletion for unreadable booking history (%#)', ({ history }) => {
    let blocked = false;
    service.removeIfUnused('1').subscribe({ error: () => blocked = true });
    http.expectOne(`${base}/1`).flush({ id: '1', type: 'service' });
    http.expectOne(bookings).flush(history);
    expect(blocked).toBe(true);
    http.expectNone((request) => request.method === 'DELETE');
  });

  it('blocks deletion if booking history is unavailable', () => {
    let blocked = false;
    service.removeIfUnused('1').subscribe({ error: () => blocked = true });
    http.expectOne(`${base}/1`).flush({ id: '1', type: 'venue' });
    http.expectOne(bookings).flush({}, { status: 500, statusText: 'Unavailable' });
    expect(blocked).toBe(true);
    http.expectNone((request) => request.method === 'DELETE');
  });

  it('checks all bookings afresh and compares IDs exactly', () => {
    let completed = false;
    service.removeIfUnused('1').subscribe(() => completed = true);
    http.expectNone((request) => request.method === 'DELETE');
    http.expectOne(`${base}/1`).flush({ id: '1', type: 'venue' });
    http.expectOne(bookings).flush([{ serviceId: '10' }]);
    const deletion = http.expectOne(`${base}/1`);
    expect(deletion.request.method).toBe('DELETE'); deletion.flush({ id: '1' });
    expect(completed).toBe(true);
    service.removeIfUnused('1').subscribe({ error: () => {} });
    http.expectOne(`${base}/1`).flush({ id: '1', type: 'venue' });
    http.expectOne(bookings).flush([{ serviceId: '1' }]);
    http.expectNone((request) => request.method === 'DELETE');
  });

  it('does not delete a different record or a catering listing', () => {
    for (const listing of [{ id: '2', type: 'venue' }, { id: '1', type: 'catering' }]) {
      service.removeIfUnused('1').subscribe({ error: () => {} });
      http.expectOne(`${base}/1`).flush(listing);
      http.expectOne(bookings).flush([]);
      http.expectNone((request) => request.method === 'DELETE');
    }
  });
});
