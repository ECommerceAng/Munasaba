import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { approvedGuard } from '@core/auth/auth.guard';
import { MyCompany } from './pages/my-company/my-company';
import { SellerHome } from './pages/seller-home/seller-home';

const routes: Routes = [
  { path: 'rentals', loadComponent: () => import('../rentals/pages/rental-management').then(m => m.RentalManagement) },
  { path: 'availability', loadComponent: () => import('../rentals/pages/rental-management').then(m => m.RentalManagement), data: { calendar: true } },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class SellerRoutingModule {}
