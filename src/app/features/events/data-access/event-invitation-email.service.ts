import { Injectable } from '@angular/core';
import emailjs from '@emailjs/browser';
import { environment } from '../../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class EventInvitationEmailService {
  get configured(): boolean {
    const config = environment.emailjs;
    return [config.accountServiceId, config.accountPublicKey, config.invitationTemplateId]
      .every(value => !!value?.trim() && !value.startsWith('YOUR_'));
  }
  assertConfigured(): void {
    if (!this.configured) throw new Error('Invitation email is not configured yet. Add the event invitation template in EmailJS.');
  }
  async send(email: string, name: string, eventName: string, inviter: string, role: string): Promise<void> {
    this.assertConfigured();
    const config = environment.emailjs;
    await emailjs.send(config.accountServiceId, config.invitationTemplateId, {
      to_email: email, to_name: name, event_name: eventName, inviter_name: inviter,
      event_role: role, event_url: new URL('/events', location.origin).href,
    }, { publicKey: config.accountPublicKey });
  }
}
