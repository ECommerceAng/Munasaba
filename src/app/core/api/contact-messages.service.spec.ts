import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ContactMessagesService } from './contact-messages.service';
import { AuthService } from '../auth/auth.service';
import { accountSession } from '../auth/account-access.testing';
import { environment } from '../../../environments/environment';
describe('Contact messages and support access', () => {
  let http: HttpTestingController;
  let api: ContactMessagesService;
  let session: ReturnType<typeof accountSession>;
  beforeEach(() => {
    session = accountSession();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: session.auth },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ContactMessagesService);
  });
  afterEach(() => http.verify());
  it('does not report success before MockAPI actually accepts the message', async () => {
    const result = api.submit({
      name: 'Customer',
      email: 'customer@example.test',
      subject: 'Question',
      message: 'A question about the platform.',
    });
    const req = http.expectOne(environment.api.admin + '/notifications');
    expect(req.request.body).toMatchObject({
      userId: 'platform-support',
      type: 'support-message',
      isRead: false,
    });
    req.flush({ id: 'saved' });
    expect((await result).id).toBe('saved');
  });
  it('rejects malformed contact details without sending HTTP', () => {
    expect(() => api.submit({ name: '', email: 'bad', subject: '', message: 'short' })).toThrow();
    http.expectNone(() => true);
  });
  it('does not allow a customer to read the administrator support inbox', async () => {
    await expect(api.inbox()).rejects.toThrow('role');
    http.expectNone(() => true);
  });
});
