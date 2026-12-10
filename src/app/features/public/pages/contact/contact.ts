import { ContactMessagesService } from '@core/api/contact-messages.service';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { AuthService } from '@core/auth/auth.service';

@Component({
  selector: 'app-contact',
  standalone: false,
  templateUrl: './contact.html',
  styleUrl: '../page.scss',
})
export class Contact {
  private readonly auth = inject(AuthService);
  protected readonly sent = signal(false);protected readonly sending=signal(false);protected readonly error=signal('');private messages=inject(ContactMessagesService);

  // Pre-fill name/email for logged-in users
  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: [this.auth.profile()?.fullName ?? '', Validators.required],
    email: [this.auth.profile()?.email ?? '', [Validators.required, Validators.email]],
    subject: ['', Validators.required],
    message: ['', [Validators.required, Validators.minLength(10)]],
  });

  async submit(): Promise<void> {
    if(this.sending())return;
    if(this.form.invalid){this.form.markAllAsTouched();return;}
    this.sending.set(true);this.sent.set(false);this.error.set('');
    try{await this.messages.submit(this.form.getRawValue());this.sent.set(true);this.form.reset();}catch(e){this.error.set(e instanceof Error?e.message:'Could not send your message. Please try again.');}finally{this.sending.set(false);}
  }
}
