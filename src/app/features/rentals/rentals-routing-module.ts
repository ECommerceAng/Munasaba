import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';

import { RentalCheckout } from './pages/rental-checkout';
import { RentalDetails } from './pages/rental-details';

const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: '1' },
  { path: 'my', loadComponent: () => import('./pages/rental-tracking').then(m => m.RentalTracking), data: { view: 'list' } },
  { path: 'orders/:id/confirmation', loadComponent: () => import('./pages/rental-tracking').then(m => m.RentalTracking), data: { view: 'confirmation' } },
  { path: 'orders/:id', loadComponent: () => import('./pages/rental-tracking').then(m => m.RentalTracking), data: { view: 'details' } },
  { path: 'demo/manage', loadComponent: () => import('./pages/rental-management').then(m => m.RentalManagement), data: { demo: true } },
  { path: 'demo/calendar', loadComponent: () => import('./pages/rental-management').then(m => m.RentalManagement), data: { demo: true, calendar: true } },
  { path: ':productId/checkout', component: RentalCheckout },
  { path: ':productId', component: RentalDetails },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class RentalsRoutingModule {}
