import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';
import { SharedModule } from '@shared/shared-module';
import { OfferingWorkspacePage } from '../../../shared/components/offering-workspace/offering-workspace-page';
import { MyBookingsPage } from '../components/my-bookings-page';

/** Services feature route entry. The shared workspace reads this route's kind/view data. */
@Component({
  selector: 'app-services-page',
  standalone: true,
  imports: [SharedModule, OfferingWorkspacePage, MyBookingsPage],
  template: `
    <app-my-bookings-page *ngIf="isMyBookings$ | async; else offerings" />
    <ng-template #offerings><app-offering-workspace-page /></ng-template>
  `,
})
export class ServicesPage {
  private readonly route = inject(ActivatedRoute);
  readonly isMyBookings$ = this.route.data.pipe(map((data) => data['view'] === 'my-bookings'));
}
