import { AuthService } from '@core/auth/auth.service';
import { NavigationEnd, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, startWith } from 'rxjs';
import { Component, inject, effect } from '@angular/core';

@Component({
  selector: 'app-seller-layout',
  standalone: false,
  styleUrl: './seller-layout.scss',
  templateUrl: './seller-layout.html',
})
export class SellerLayout {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly isProviderPage = toSignal(
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      map(() => this.onProviderPage()),
      startWith(this.onProviderPage()),
    ), { initialValue: false },
  );
  private onProviderPage(): boolean {
    return ['/seller/home', '/seller/services', '/seller/manage-bookings', '/seller/service-availability']
      .includes(this.router.url.split(/[?#]/)[0].replace(/\/$/, ''));
  }
  constructor() {
    let previous = '';
    effect(() => {
      const user = this.auth.profile();
      const key = user ? `${user.id}:${user.role}:${user.status}` : '';
      if (previous && previous !== key) void this.router.navigateByUrl('/home', {replaceUrl: true});
      previous = key;
    });
  }
}
