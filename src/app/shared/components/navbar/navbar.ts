import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';

@Component({
  selector: 'app-navbar',
  standalone: false,
  templateUrl: './navbar.html',
  styleUrl: './navbar.scss',
})
export class Navbar {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected menuOpen = false;

  /** Add / remove links here — the whole team shares this list. */
  protected readonly links = [
    { label: 'Venues', path: '/venues' },
    { label: 'Services', path: '/services' },
    { label: 'Catering', path: '/catering' },
    { label: 'Rentals', path: '/rentals' },
    { label: 'Shop', path: '/shop' },
    { label: 'Marketplace', path: '/marketplace' },
    { label: 'Events', path: '/events' },
  ];

  async logout(): Promise<void> {
    await this.auth.logout();
    this.router.navigate(['/']);
  }
}
