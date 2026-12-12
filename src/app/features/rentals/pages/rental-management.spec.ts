import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { of, throwError } from 'rxjs';
import { Rental, RENTAL_TERMS_VERSION } from '../data-access/rental-api.models';
import { RentalService } from '../data-access/rental.service';
import { RentalLanguageService } from '../rental-language.service';
import { RentalManagement } from './rental-management';

describe('RentalManagement', () => {
  afterEach(() => vi.useRealTimers());

  it('updates payment status, balance and the delivery action during background refreshes', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const rental: Rental = {
      id: '1',
      rentalNumber: 'RNT-1',
      companyId: '1',
      userId: 'customer',
      eventId: null,
      items: [{ productId: '1', productName: 'Chair', quantity: 1, unitDailyPrice: 20, total: 20 }],
      startDate: '2026-12-18',
      endDate: '2026-12-19',
      actualReturnDate: null,
      rentalDays: 1,
      rentalCost: 20,
      deliveryFee: 5,
      securityDeposit: 5,
      totalPrice: 30,
      rentalStatus: 'approved',
      payment: { status: 'pending', isMock: true },
      depositStatus: 'pending',
      contract: { accepted: true, termsVersion: RENTAL_TERMS_VERSION },
      deliveryAddress: { city: 'Amman' },
      conditionBefore: {},
      conditionAfter: {},
      statusHistory: [],
      createdAt: '2026-12-11T10:00:00Z',
    };
    const paidRental: Rental = {
      ...rental,
      payment: { status: 'paid', isMock: true, paidAmount: 30 },
      depositStatus: 'held',
    };
    const returnedRental: Rental = {
      ...paidRental,
      rentalStatus: 'returned',
      totalPrice: 45,
      actualReturnDate: '2026-12-20',
      payment: { ...paidRental.payment, depositApplied: 5 },
      depositStatus: 'forfeited',
      statusHistory: [{ status: 'returned', lateFee: 15 }],
    };
    const listRentals = vi.fn()
      .mockReturnValueOnce(of([rental]))
      .mockReturnValueOnce(throwError(() => new Error('Temporary network error')))
      .mockReturnValueOnce(of([paidRental]))
      .mockReturnValue(of([returnedRental]));

    TestBed.configureTestingModule({
      imports: [RentalManagement],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: {
          ready: Promise.resolve(),
          profile: () => ({ id: 'owner', role: 'equipmentOwner', status: 'approved' }),
        } },
        { provide: RentalService, useValue: {
          findEquipmentCompanyId: () => of('1'),
          listRentals,
        } },
        { provide: RentalLanguageService, useValue: { language: () => 'en', direction: () => 'ltr' } },
      ],
    });
    const fixture = TestBed.createComponent(RentalManagement);
    const page = fixture.nativeElement as HTMLElement;
    const deliveryButton = () => Array.from(page.querySelectorAll('button'))
      .find(button => button.textContent?.trim() === 'Record delivery');
    const paymentValues = () => Array.from(page.querySelectorAll('.rental-payment-summary dd'))
      .map(value => value.textContent?.trim());

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(page.textContent).toContain('Waiting for the customer to pay before delivery.');
    });
    expect(deliveryButton()).toBeUndefined();
    expect(paymentValues()).toEqual(['Unpaid', '0 JOD', '30 JOD']);

    await vi.advanceTimersByTimeAsync(5_000);
    fixture.detectChanges();
    expect(page.textContent).toContain('Waiting for the customer to pay before delivery.');
    expect(page.querySelector('[role="alert"]')).toBeNull();

    await vi.advanceTimersByTimeAsync(5_000);
    fixture.detectChanges();
    expect(deliveryButton()).toBeDefined();
    expect(paymentValues()).toEqual(['Paid in full', '30 JOD', '0 JOD']);

    await vi.advanceTimersByTimeAsync(5_000);
    fixture.detectChanges();
    expect(paymentValues()).toEqual(['Balance outstanding', '30 JOD', '10 JOD']);
    expect(listRentals).toHaveBeenCalledTimes(4);

    fixture.destroy();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(listRentals).toHaveBeenCalledTimes(4);
  });
});
