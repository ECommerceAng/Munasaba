import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { OfferingWorkspacePage } from './pages/offering-workspace-page';

const routes: Routes = [
  { path: '', component: OfferingWorkspacePage, data: { kind: 'service', view: 'listing' } },
  { path: 'my-bookings', component: OfferingWorkspacePage, data: { kind: 'service', view: 'my-bookings' } },
  { path: 'manage', component: OfferingWorkspacePage, data: { kind: 'service', view: 'manage' } },
  { path: 'manage-bookings', component: OfferingWorkspacePage, data: { kind: 'service', view: 'manage-bookings' } },
  { path: ':id/book', component: OfferingWorkspacePage, data: { kind: 'service', view: 'booking' } },
  { path: ':id', component: OfferingWorkspacePage, data: { kind: 'service', view: 'details' } },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class ServicesRoutingModule {}
