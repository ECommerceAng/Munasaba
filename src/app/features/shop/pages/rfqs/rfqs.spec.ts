import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { RfqsModule } from '../../rfqs-module';
import { RfqsService } from '../../data-access/rfqs-service';
import { ShopSession } from '../../data-access/shop-session';
import { EventsService } from '../../../events/data-access/events.service';
import { Rfqs } from './rfqs';

describe('Quote request language', () => {
  it('uses the site language for supplier requests, statuses, offer fields and messages', async () => {
    TestBed.configureTestingModule({
      imports: [RfqsModule],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { ready: Promise.resolve(), isSupplier: () => true } },
        { provide: EventsService, useValue: {} },
        { provide: ShopSession, useValue: {
          getCompanies: async () => [{ id: 'c1', name: 'Event equipment' }],
          getSellerCompany: async () => ({ id: 'c1' }),
        } },
        { provide: RfqsService, useValue: { getRequests: async () => [{
          id: 'r1', title: 'Event seating', status: 'open', description: 'Twenty chairs',
          location: 'Amman', eventDate: '2027-05-20', deadline: '2027-05-18',
          budget: 100, requirements: [{ name: 'Chairs', quantity: 20 }], offers: [],
        }] } },
      ],
    });
    const language = TestBed.inject(LanguageService);
    language.setLanguage('en');
    const fixture = TestBed.createComponent(Rfqs);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.isLoading()).toBe(false));
    fixture.detectChanges(); await fixture.whenStable();
    fixture.componentInstance.errorMessage.set('Enter a positive price and the offer terms.');
    fixture.detectChanges();
    const text = () => fixture.nativeElement.textContent;
    expect(text()).toContain('Quote requests');
    expect(text()).toContain('Submit or update your offer');
    expect(text()).toContain('Save offer');
    expect(text()).toContain('Enter a positive price and the offer terms.');
    expect(text()).not.toMatch(/[\u0600-\u06ff]/);
    const secondRequest = { ...fixture.componentInstance.selected()!, id: 'r2', title: 'Garden reception', location: 'Irbid', requirements: [{ name: 'Tables', quantity: 5 }] };
    fixture.componentInstance.requests.update(requests => [...requests, secondRequest]);
    fixture.detectChanges();
    fixture.nativeElement.querySelectorAll('.request-choice')[1].click();
    fixture.detectChanges(); await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.selected-request-heading').textContent).toContain('Garden reception');
    expect(fixture.nativeElement.querySelector('.offer-request-context').textContent).toContain('Garden reception');
    expect(fixture.nativeElement.querySelector('.request-details-panel').textContent).toContain('Irbid');
    expect(fixture.nativeElement.querySelector('.request-requirements').textContent).toContain('Tables');
    language.setLanguage('ar'); fixture.detectChanges();
    expect(text()).toContain('طلبات عروض الأسعار');
    expect(text()).toContain('حفظ العرض');
    expect(text()).toContain('أدخل سعرًا موجبًا وشروط العرض.');
    language.setLanguage('en');
  });
});
