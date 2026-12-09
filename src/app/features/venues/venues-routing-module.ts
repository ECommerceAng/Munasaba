import { customerGuard, roleGuard } from '@core/auth/auth.guard';
import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { VenuesPage } from './pages/venues-page';

const routes: Routes = [
  { path: '', component: VenuesPage, data: { kind: 'venue', view: 'listing' } },
  { path: ':id/book', canActivate: [customerGuard], component: VenuesPage, data: { kind: 'venue', view: 'booking' } },
  { path: ':id', component: VenuesPage, data: { kind: 'venue', view: 'details' } },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class VenuesRoutingModule {}
