import { Component, inject } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';

@Component({
  selector: 'app-home',
  standalone: false,
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  protected readonly auth = inject(AuthService);

  protected readonly categories = [
    { key: 'nav.venues', path: '/venues', icon: '🏛️' },
    { key: 'nav.services', path: '/services', icon: '🎤' },
    { key: 'nav.catering', path: '/catering', icon: '🍽️' },
    { key: 'nav.rentals', path: '/rentals', icon: '🪑' },
    { key: 'nav.shop', path: '/shop', icon: '🛍️' },
    { key: 'nav.events', path: '/events', icon: '🎉' },
  ];
}
