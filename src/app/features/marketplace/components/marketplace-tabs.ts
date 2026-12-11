import { Component, inject } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';

/** Tabs at the top of every marketplace page, so the customer can switch pages without the navbar dropdown. */
@Component({
  selector: 'app-marketplace-tabs',
  standalone: false,
  template: `
    <div class="section-bar">
      <nav class="section-tabs" [attr.aria-label]="'Marketplace' | translate">
        <a routerLink="/marketplace/products" routerLinkActive="active" ariaCurrentWhenActive="page">{{ 'All equipment' | translate }}</a>
        <a routerLink="/marketplace/compare" routerLinkActive="active" ariaCurrentWhenActive="page">{{ 'Compare products' | translate }}</a>
        <a routerLink="/marketplace/search" routerLinkActive="active" ariaCurrentWhenActive="page">{{ 'Advanced search' | translate }}</a>
        @if (auth.canUseCustomerFeatures()) {
          <a routerLink="/marketplace/wishlist" routerLinkActive="active" ariaCurrentWhenActive="page">{{ 'Wishlist' | translate }}</a>
        }
      </nav>
      <div class="section-bar-actions"><ng-content /></div>
    </div>
  `,
})
export class MarketplaceTabs {
  protected readonly auth = inject(AuthService);
}
