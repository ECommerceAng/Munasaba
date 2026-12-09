import { Component } from '@angular/core';
import { OfferingWorkspacePage } from '../../../shared/components/offering-workspace/offering-workspace-page';

/** Services feature route entry. The shared workspace reads this route's kind/view data. */
@Component({
  selector: 'app-services-page',
  standalone: true,
  imports: [OfferingWorkspacePage],
  template: '<app-offering-workspace-page />',
})
export class ServicesPage {}
