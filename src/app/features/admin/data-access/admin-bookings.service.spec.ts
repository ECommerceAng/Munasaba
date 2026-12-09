import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AdminBookingsService, BookingMonitorData } from './admin-bookings.service';
import { environment } from '../../../../environments/environment';

describe('AdminBookingsService read-only monitoring', () => {
  let service: AdminBookingsService;
  let http: HttpTestingController;
  const bookings = `${environment.api.services}/bookings`;
  const listings = `${environment.api.services}/services`;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AdminBookingsService); http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('joins exact listing IDs to classify venue and service bookings using GET only', () => {
    let result: BookingMonitorData | undefined;
    service.load().subscribe((data) => result = data);
    const request = http.expectOne(bookings); expect(request.request.method).toBe('GET');
    request.flush([{ id: '1', serviceId: '1', status: 'confirmed' }, { id: '2', serviceId: '10', status: 'pending' }]);
    const lookup = http.expectOne(listings); expect(lookup.request.method).toBe('GET');
    lookup.flush([{ id: '1', name: 'Event Hall', type: 'venue' }, { id: '10', name: 'Event Planning', type: 'service' }]);
    expect(result?.bookings.map((booking) => booking.type)).toEqual(['venue', 'service']);
    expect(result?.bookings[1].listingName).toBe('Event Planning');
    http.expectNone((next) => next.method !== 'GET');
  });

  it('keeps invalid placeholder records unclassified instead of inventing valid states', () => {
    let result: BookingMonitorData | undefined;
    service.load().subscribe((data) => result = data);
    http.expectOne(bookings).flush([{ id: '1', serviceId: 'Invalid faker method - random.word', bookingType: 'Invalid faker method - random.word', status: 'Invalid faker method - random.word' }]);
    http.expectOne(listings).flush([]);
    expect(result?.bookings[0].type).toBe('unknown'); expect(result?.bookings[0].status).toBe('unknown');
    expect(result?.bookings[0].invalidData).toBe(true);
  });

  it('preserves bookings if listing lookup fails and reports that lookup failure', () => {
    let result: BookingMonitorData | undefined;
    service.load().subscribe((data) => result = data);
    http.expectOne(bookings).flush([{ id: '1', bookingType: 'venue', status: 'confirmed' }]);
    http.expectOne(listings).flush({}, { status: 500, statusText: 'Unavailable' });
    expect(result?.bookings.length).toBe(1); expect(result?.bookingsFailed).toBe(false);
    expect(result?.listingsFailed).toBe(true); expect(result?.bookings[0].type).toBe('venue');
  });

  it('distinguishes unavailable bookings from an empty successful response', () => {
    let result: BookingMonitorData | undefined;
    service.load().subscribe((data) => result = data);
    http.expectOne(bookings).flush({}, { status: 500, statusText: 'Unavailable' }); http.expectOne(listings).flush([]);
    expect(result?.bookingsFailed).toBe(true); expect(result?.bookings).toEqual([]);
  });

  it('fetches fresh details using GET and rejects the wrong booking', () => {
    let failed = false;
    service.get('1').subscribe({ error: () => failed = true });
    const request = http.expectOne(`${bookings}/1`); expect(request.request.method).toBe('GET');
    request.flush({ id: '2' }); expect(failed).toBe(true);
    http.expectNone((next) => next.method !== 'GET');
  });
});
