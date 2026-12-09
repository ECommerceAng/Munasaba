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
  protected readonly sent = signal(false);

  // Pre-fill name/email for logged-in users
  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: [this.auth.profile()?.fullName ?? '', Validators.required],
    email: [this.auth.profile()?.email ?? '', [Validators.required, Validators.email]],
    subject: ['', Validators.required],
    message: ['', [Validators.required, Validators.minLength(10)]],
  });

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    // TODO: send to the API when a "messages" resource exists.
    console.log('Contact message', this.form.getRawValue());
    this.sent.set(true);
    this.form.reset();
  }
}
