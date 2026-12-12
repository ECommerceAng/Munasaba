import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { LanguageService } from '@core/i18n/language.service';
import { dateRangeValidator, today } from '@shared/validators/date-range.validator';
import { EventsService } from '../../data-access/events.service';
import {
  EVENT_STATUSES,
  EVENT_TYPES,
  EventItem,
  NO_PROFILE,
  newEvent,
} from '../../data-access/event.model';

/** Create Event (/events/new) and Edit Event (/events/:id/edit). */
@Component({
  selector: 'app-event-form',
  standalone: false,
  styleUrl: './event-form.scss',
  templateUrl: './event-form.html',
})
export class EventForm {
  private readonly api = inject(EventsService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly language = inject(LanguageService);

  protected readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id');
  protected readonly types = EVENT_TYPES;
  protected readonly statuses = EVENT_STATUSES;
  protected readonly today = today();
  protected readonly loading = signal(false);
  protected readonly error = signal('');

  /** Centres of the scalloped header badge's 12 petals. */
  protected readonly petals = Array.from({ length: 12 }, (_, i) => {
    const a = (i * Math.PI) / 6;
    return { x: 50 + 37 * Math.cos(a), y: 50 + 37 * Math.sin(a) };
  });

  protected readonly form = inject(FormBuilder).nonNullable.group(
    {
      name: ['', [Validators.required, Validators.maxLength(100)]],
      eventType: ['', Validators.required],
      startDate: ['', Validators.required],
      endDate: ['', Validators.required],
      city: ['', Validators.required],
      address: [''],
      guestsCount: [
        50,
        [
          Validators.required,
          Validators.min(1),
          Validators.max(100000),
          Validators.pattern(/^\d+$/),
        ],
      ],
      budget: [0, [Validators.required, Validators.min(0)]],
      description: ['', Validators.maxLength(1000)],
      venueImage: ['', Validators.pattern(/^https?:\/\/\S+$/)],
      status: ['planning' as EventItem['status']],
    },
    // Editing an event that already started must still be saveable.
    { validators: dateRangeValidator('startDate', 'endDate', this.id !== null) },
  );

  constructor() {
    if (this.id) {
      this.loading.set(true);
      this.api.get(this.id).subscribe({
        next: (e) => {
          this.form.patchValue({ ...e, city: e.location.city, address: e.location.address ?? '' });
          this.loading.set(false);
        },
        error: () => {
          this.error.set('Event not found.');
          this.loading.set(false);
        },
      });
    }
  }

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { city, address, ...v } = this.form.getRawValue();
    const changes = {
      ...v,
      name: v.name.trim(),
      location: { city: city.trim(), address: address.trim() },
    };

    this.loading.set(true);
    this.error.set('');
    try {
      let saved: EventItem;
      if (this.id) {
        saved = await firstValueFrom(this.api.update(this.id, changes));
      } else {
        await this.auth.ready;
        const userId = this.auth.profile()?.id;
        if (!userId) {
          this.error.set(NO_PROFILE);
          return;
        }
        saved = await firstValueFrom(this.api.create({ ...newEvent(userId), ...changes }));
      }
      await this.router.navigate(['/events', saved.id]);
    } catch {
      this.error.set('Could not save the event. Try again.');
    } finally {
      this.loading.set(false);
    }
  }

  /** "12 Dec – 14 Dec" for the live preview, in the current language. */
  protected dateRange(): string {
    const { startDate, endDate } = this.form.getRawValue();
    const fmt = new Intl.DateTimeFormat(this.language.lang() === 'ar' ? 'ar-JO' : 'en-GB', {
      day: 'numeric',
      month: 'short',
    });
    const show = (d: string) => {
      const date = new Date(`${d}T00:00:00`);
      return d && Number.isFinite(date.getTime()) ? fmt.format(date) : '';
    };
    const [start, end] = [show(startDate), show(endDate)];
    if (!start && !end) return '';
    if (!end || start === end) return start || end;
    return `${start || '…'} – ${end}`;
  }

  protected invalid(name: keyof typeof this.form.controls): boolean {
    const c = this.form.controls[name];
    return c.touched && c.invalid;
  }
}
