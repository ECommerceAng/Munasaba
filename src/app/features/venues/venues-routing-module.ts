import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { OfferingWorkspacePage } from '../services/pages/offering-workspace-page';

const routes: Routes = [
  { path: '', component: OfferingWorkspacePage, data: { kind: 'venue', view: 'listing' } },
  { path: ':id/book', component: OfferingWorkspacePage, data: { kind: 'venue', view: 'booking' } },
  { path: ':id', component: OfferingWorkspacePage, data: { kind: 'venue', view: 'details' } },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class VenuesRoutingModule {}
