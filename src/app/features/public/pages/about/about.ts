import { Component, computed, inject } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';

interface InfoCard {
  icon: string;
  title: string;
  text: string;
}

@Component({
  selector: 'app-about',
  standalone: false,
  templateUrl: './about.html',
  styleUrl: './about.scss',
})
export class About {
  private readonly auth = inject(AuthService);

  /** "Start planning" goes to the event form for customers, otherwise to register. */
  protected readonly startPath = computed(() =>
    this.auth.canUseCustomerFeatures() ? '/events/new' : '/account/register',
  );

  /** The three kinds of people Munasaba is built for. */
  protected readonly communities: InfoCard[] = [
    {
      icon: '♡',
      title: 'Hosts & families',
      text: 'Plan your event, compare offers from different companies, then book and pay in one place.',
    },
    {
      icon: '◇',
      title: 'Equipment companies',
      text: 'List equipment for sale or rent, and manage stock, orders and rental contracts from one dashboard.',
    },
    {
      icon: '✦',
      title: 'Service companies',
      text: 'Show your venues, catering and services, set your availability and answer booking requests.',
    },
  ];

  protected readonly steps: InfoCard[] = [
    { icon: '01', title: 'Create your event', text: 'Tell us the occasion, the date, the number of guests and your budget.' },
    { icon: '02', title: 'Choose what you need', text: 'Pick a venue, services, catering and equipment from approved companies.' },
    { icon: '03', title: 'Book and celebrate', text: 'Send your requests, follow every booking, and enjoy the day.' },
  ];

  protected readonly values: InfoCard[] = [
    { icon: '✓', title: 'Trusted companies', text: 'Our team reviews every company before it can sell on Munasaba.' },
    { icon: '◎', title: 'Everything in one place', text: 'Venues, services, catering and equipment, without twenty phone calls.' },
    { icon: '⌂', title: 'Local first', text: 'Built for occasions in Jordan, with prices in your currency.' },
    { icon: 'ع', title: 'Arabic & English', text: 'The whole platform works in both languages, right to left included.' },
  ];
}
