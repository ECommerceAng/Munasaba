import { AuthService } from '@core/auth/auth.service';
import { NavigationEnd, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map, startWith } from 'rxjs';
import { Component, inject, effect } from '@angular/core';

@Component({
  selector: 'app-public-layout',
  standalone: false,
  styleUrl: './public-layout.scss',
  templateUrl: './public-layout.html',
})
export class PublicLayout {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  /** True on the home page, which uses the reel-style navbar and footer. */
  protected readonly isHome = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.onHome()),
      startWith(this.onHome()),
    ),
    { initialValue: false },
  );
  /** Equipment-only tools and the compatibility company orders route. */
  protected readonly isEquipmentWorkspace = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.onEquipmentWorkspace()),
      startWith(this.onEquipmentWorkspace()),
    ),
    { initialValue: false },
  );
  private onEquipmentWorkspace(): boolean {
    const path = this.router.url.split(/[?#]/)[0].replace(/\/$/, '');
    return ['/ai/seller-assistant', '/ai/photo-enhancer', '/ai/condition-check',
      '/ai/pricing-advisor', '/ai/inventory-tracking', '/shop/manage-orders'].includes(path);
  }
  private onHome(): boolean {
    const path = this.router.url.split(/[?#]/)[0];
    return path === '/' || path === '/home';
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
