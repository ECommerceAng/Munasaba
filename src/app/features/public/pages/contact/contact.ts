import { ContactMessagesService } from '@core/api/contact-messages.service';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';

/**
 * Contact details shown on the page.
 * NOTE: placeholders — replace with the team's real email / phone / address.
 */
const CONTACT_INFO = [
  { icon: '✉', label: 'Email', value: 'support@munasaba.jo', href: 'mailto:support@munasaba.jo' },
  { icon: '☏', label: 'Phone', value: '+962 6 000 0000', href: 'tel:+96260000000' },
  { icon: '⌖', label: 'Location', value: 'Amman, Jordan', href: '' },
  { icon: '◷', label: 'Working hours', value: 'Sat – Thu, 9:00 – 18:00', href: '' },
];

@Component({
  selector: 'app-contact',
  standalone: false,
  templateUrl: './contact.html',
  styleUrl: './contact.scss',
})
export class Contact {
  private readonly auth = inject(AuthService);
  private readonly messages = inject(ContactMessagesService);
  private readonly language = inject(LanguageService);

  protected readonly info = CONTACT_INFO;
  /** Quick topics: clicking one fills the subject field. */
  protected readonly topics = ['General question', 'Booking or order', 'Become a supplier', 'Technical problem'];

  protected readonly sent = signal(false);
  protected readonly sending = signal(false);
  protected readonly error = signal('');

  // Pre-fill name/email for logged-in users
  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: [this.auth.profile()?.fullName ?? '', Validators.required],
    email: [this.auth.profile()?.email ?? '', [Validators.required, Validators.email]],
    subject: ['', Validators.required],
    message: ['', [Validators.required, Validators.minLength(10)]],
  });

  pickTopic(topic: string): void {
    this.form.controls.subject.setValue(this.language.translate(topic));
  }

  /** True when a field was touched and is invalid (to show its red message). */
  invalid(name: 'name' | 'email' | 'subject' | 'message'): boolean {
    const control = this.form.controls[name];
    return control.touched && control.invalid;
  }

  async submit(): Promise<void> {
    if (this.sending()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.sending.set(true);
    this.sent.set(false);
    this.error.set('');
    try {
      await this.messages.submit(this.form.getRawValue());
      this.sent.set(true);
      this.form.reset();
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not send your message. Please try again.');
    } finally {
      this.sending.set(false);
    }
  }
}
