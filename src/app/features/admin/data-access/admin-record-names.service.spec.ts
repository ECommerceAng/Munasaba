import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AdminUsersApiService, AdminCompaniesApiService } from './admin-accounts.service';
import { AdminProductsService } from './admin-products.service';
import { AdminNameDirectory, AdminRecordNamesService, emptyAdminNames } from './admin-record-names.service';

describe('Admin record display names', () => {
  let names: AdminRecordNamesService;
  let users: { list: ReturnType<typeof vi.fn> };
  let products: { list: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    users = { list: vi.fn(() => of([{ id: '5', fullName: 'Customer Five' }, { id: '25', fullName: 'Maya Customer' }])) };
    products = { list: vi.fn(() => of([{ id: 'p1', name: 'Round Table' }])) };
    TestBed.configureTestingModule({ providers: [
      { provide: AdminUsersApiService, useValue: users },
      { provide: AdminCompaniesApiService, useValue: { list: () => of([{ id: '2', name: 'Event Equipment' }]) } },
      { provide: AdminProductsService, useValue: products },
    ] });
    names = TestBed.inject(AdminRecordNamesService);
  });
  it('resolves exact account IDs from one bulk request and keeps original records unchanged', () => {
    const record = { userId: '25', companyId: '2', items: [{ productId: 'p1' }] };
    names.load(true).subscribe(directory => {
      expect(names.customer(record, directory)).toBe('Maya Customer');
      expect(names.company(record, directory)).toBe('Event Equipment');
      expect(names.title(record, directory, 'Purchase order')).toBe('Round Table');
      expect(names.customer({ userId: '35' }, directory)).toBe('Customer unavailable');
    });
    expect(users.list).toHaveBeenCalledTimes(1);
    expect(products.list).toHaveBeenCalledTimes(1);
    expect(record).toEqual({ userId: '25', companyId: '2', items: [{ productId: 'p1' }] });
  });
  it('keeps saved product names when the current listing has been renamed', () => {
    const directory: AdminNameDirectory = { ...emptyAdminNames(), products: { p1: 'New name' } };
    expect(names.title({ items: [{ productId: 'p1', productName: 'Original Table' }, { productName: 'Event Chair' }] }, directory, 'Order'))
      .toBe('Original Table · Event Chair');
  });
  it('keeps available company names when customer lookup fails, without returning account IDs', () => {
    users.list.mockReturnValue(throwError(() => new Error('offline')));
    names.load().subscribe(directory => {
      expect(names.customer({ userId: '25' }, directory)).toBe('Customer unavailable');
      expect(names.customer({ userId: '25', customerName: 'Saved Customer' }, directory)).toBe('Saved Customer');
      expect(names.company({ companyId: '2' }, directory)).toBe('Event Equipment');
    });
    expect(products.list).not.toHaveBeenCalled();
  });
  it('uses readable fallbacks for records without names and does not mistake a receiver for the customer', () => {
    const directory = emptyAdminNames();
    expect(names.title({ orderNumber: 'ORD-secret', items: [{ productName: 'Invalid faker method', productId: 'p1' }] }, directory, 'Purchase order')).toBe('Purchase order');
    expect(names.company({ companyName: '5', companyId: '5' }, directory)).toBe('Company unavailable');
    expect(names.customer({ userId: '25', deliveryAddress: { contactName: 'Delivery recipient' } }, directory)).toBe('Customer unavailable');
  });
});
