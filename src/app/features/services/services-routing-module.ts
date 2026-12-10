import { customerGuard, roleGuard } from '@core/auth/auth.guard';
import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { ServicesPage } from './pages/services-page';

const routes: Routes = [
  { path: '', component: ServicesPage, data: { kind: 'service', view: 'listing' } },
  { path: 'my-bookings', canActivate: [customerGuard], component: ServicesPage, data: { kind: 'service', view: 'my-bookings' } },
  { path: 'manage', redirectTo:'/seller/services',pathMatch:'full' },
  { path: 'manage-bookings', redirectTo:'/seller/manage-bookings',pathMatch:'full' },
  { path: ':id/book', canActivate: [customerGuard], component: ServicesPage, data: { kind: 'service', view: 'booking' } },
  { path: ':id', component: ServicesPage, data: { kind: 'service', view: 'details' } },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class ServicesRoutingModule {}
