import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';
import emailjs from '@emailjs/browser';
import { environment } from '../../../../environments/environment';
import { AuthService } from '@core/auth/auth.service';
import { accountSession } from '@core/auth/account-access.testing';
import { EventInvitationEmailService } from './event-invitation-email.service';
import { EventsService, InvitationDeliveryError } from './events.service';
import { newEvent } from './event.model';

describe('Event invitation email transport', () => {
  const previous = environment.emailjs.invitationTemplateId;
  afterEach(() => { environment.emailjs.invitationTemplateId = previous; vi.restoreAllMocks(); });
  it('uses a dedicated invitation template with event details and the verified recipient', async () => {
    environment.emailjs.invitationTemplateId = 'template_invitation';
    const send = vi.spyOn(emailjs, 'send').mockResolvedValue({ status: 200, text: 'OK' });
    await new EventInvitationEmailService().send('member@example.test', 'Member', 'Wedding', 'Owner', 'planner');
    expect(send).toHaveBeenCalledWith(environment.emailjs.accountServiceId, 'template_invitation', {
      to_email: 'member@example.test', to_name: 'Member', event_name: 'Wedding', inviter_name: 'Owner', event_role: 'planner', event_url: new URL('/events', location.origin).href,
    }, { publicKey: environment.emailjs.accountPublicKey });
  });
  it('does not fall back to password or OTP email when invitation setup is missing', async () => {
    environment.emailjs.invitationTemplateId = '';
    const send = vi.spyOn(emailjs, 'send');
    await expect(new EventInvitationEmailService().send('member@example.test', 'Member', 'Wedding', 'Owner', 'planner')).rejects.toThrow('not configured');
    expect(send).not.toHaveBeenCalled();
  });
});

describe('Event invite persistence and delivery', () => {
  let api: EventsService;
  let http: HttpTestingController;
  let mail: { configured: boolean; send: ReturnType<typeof vi.fn> };
  const event = { ...newEvent('1'), id: 'e1', name: 'Wedding' };
  beforeEach(() => {
    mail = { configured: true, send: vi.fn(async () => {}) };
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(),
      { provide: AuthService, useValue: accountSession().auth },
      { provide: EventInvitationEmailService, useValue: mail },
    ] });
    api = TestBed.inject(EventsService); http = TestBed.inject(HttpTestingController);
    vi.spyOn(api, 'get').mockReturnValue(of(event));
    vi.spyOn(api, 'update').mockImplementation((_id, changes) => of({ ...event, ...changes }));
  });
  afterEach(() => http.verify());
  async function resolveRecipient() {
    await vi.waitFor(() => {
      http.expectOne(req => req.url.endsWith('/users') && req.params.get('email') === 'member@example.test').flush([
        { id: '2', fullName: 'Member', email: 'member@example.test', role: 'customer', status: 'active' },
      ]);
    });
  }
  it('saves the invite before emailing and uses the registered customer email', async () => {
    const pending = api.invite('e1', 'Member@Example.test', 'planner');
    await resolveRecipient();
    const saved = await pending;
    expect(saved.teamMembers).toContainEqual(expect.objectContaining({ userId: '2', status: 'invited' }));
    expect(mail.send).toHaveBeenCalledWith('member@example.test', 'Member', 'Wedding', expect.any(String), 'planner');
    expect(api.update).toHaveBeenCalledOnce();
  });
  it('retains the invitation on delivery failure and exposes a retryable result', async () => {
    mail.send.mockRejectedValue(new Error('EmailJS unavailable'));
    const pending = api.invite('e1', 'member@example.test', 'planner');
    const rejected = expect(pending).rejects.toBeInstanceOf(InvitationDeliveryError);
    await resolveRecipient(); await rejected;
    expect(api.update).toHaveBeenCalledOnce();
  });
  it('resends pending invitations without creating duplicate team entries', async () => {
    vi.mocked(api.get).mockReturnValue(of({ ...event, teamMembers: [{ userId: '2', name: 'Member', role: 'planner', status: 'invited' }] }));
    const pending = api.resendInvitation('e1', '2');
    await vi.waitFor(() => http.expectOne(req => req.url.endsWith('/users/2')).flush({ id: '2', fullName: 'Member', email: 'member@example.test', role: 'customer', status: 'active' }));
    await pending;
    expect(mail.send).toHaveBeenCalledOnce();
    expect(api.update).not.toHaveBeenCalled();
  });
});
