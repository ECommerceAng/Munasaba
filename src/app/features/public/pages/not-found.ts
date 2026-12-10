import { Component } from '@angular/core';
@Component({
  selector: 'app-not-found',
  standalone: false,
  styleUrl: './page.scss',
  template: `<main class="page-shell">
    <section class="content-panel">
      <span class="eyebrow">404</span>
      <h1>{{ 'This page could not be found.' | translate }}</h1>
      <p>
        {{
          'The link may have changed. Continue from the homepage or search the marketplace.'
            | translate
        }}
      </p>
      <div class="actions">
        <a class="button" routerLink="/home">{{ 'Home' | translate }}</a
        ><a class="button button-light" routerLink="/marketplace/search">{{
          'Search' | translate
        }}</a>
      </div>
    </section>
  </main>`,
})
export class NotFoundPage {}
