import { customerGuard } from '@core/auth/auth.guard';
import { NgModule, inject } from '@angular/core';
import { RouterModule, Routes, Router } from '@angular/router';

import { RentalCheckout } from './pages/rental-checkout';
import { RentalDetails } from './pages/rental-details';

const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: () => inject(Router).parseUrl('/marketplace/products?offerType=rent') },
  { path: 'my', canActivate: [customerGuard], loadComponent: () => import('./pages/rental-tracking').then(m => m.RentalTracking), data: { view: 'list' } },
  { path: 'orders/:id/confirmation', canActivate: [customerGuard], loadComponent: () => import('./pages/rental-tracking').then(m => m.RentalTracking), data: { view: 'confirmation' } },
  { path: 'orders/:id', canActivate: [customerGuard], loadComponent: () => import('./pages/rental-tracking').then(m => m.RentalTracking), data: { view: 'details' } },
  { path: ':productId/checkout', component: RentalCheckout, canActivate: [customerGuard] },
  { path: ':productId', component: RentalDetails, canActivate: [customerGuard] },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class RentalsRoutingModule {}
