import { AuthService } from '@core/auth/auth.service';
import { Router } from '@angular/router';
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
