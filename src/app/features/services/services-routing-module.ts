import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { ServicesPage } from './pages/services-page';

const routes: Routes = [
  { path: '', component: ServicesPage, data: { kind: 'service', view: 'listing' } },
  { path: 'my-bookings', component: ServicesPage, data: { kind: 'service', view: 'my-bookings' } },
  { path: 'manage', component: ServicesPage, data: { kind: 'service', view: 'manage' } },
  { path: 'manage-bookings', component: ServicesPage, data: { kind: 'service', view: 'manage-bookings' } },
  { path: ':id/book', component: ServicesPage, data: { kind: 'service', view: 'booking' } },
  { path: ':id', component: ServicesPage, data: { kind: 'service', view: 'details' } },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class ServicesRoutingModule {}
