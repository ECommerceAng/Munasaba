import { customerGuard, roleGuard } from '@core/auth/auth.guard';
import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { CateringPage } from './pages/catering-page';

const routes: Routes = [
  { path: '', component: CateringPage, data: { kind: 'catering', view: 'listing' } },
  { path: ':id/book', canActivate: [customerGuard], component: CateringPage, data: { kind: 'catering', view: 'booking' } },
  { path: ':id', component: CateringPage, data: { kind: 'catering', view: 'details' } },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class CateringRoutingModule {}
