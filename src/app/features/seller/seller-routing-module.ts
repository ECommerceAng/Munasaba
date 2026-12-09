import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';

import { approvedGuard } from '@core/auth/auth.guard';
import { ManageOrders } from './pages/manage-orders/manage-orders';
import { MyCompany } from './pages/my-company/my-company';
import { SellerHome } from './pages/seller-home/seller-home';
import { ManageProductsComponent } from './pages/manage-products/manage-products';
import { InventoryManagementComponent } from './pages/inventory-management/inventory-management';

const routes: Routes = [
  { path: '', redirectTo: 'manage-products', pathMatch: 'full' },
  { path: 'home', component: SellerHome, canActivate: [approvedGuard] },
  { path: 'company', component: MyCompany },
  { path: 'manage-products', component: ManageProductsComponent, canActivate: [approvedGuard] },
  { path: 'inventory-management', component: InventoryManagementComponent, canActivate: [approvedGuard] },
  { path: 'orders', component: ManageOrders },
  { path: 'services', canActivate: [approvedGuard], loadComponent: () => import('./pages/manage-services').then(m => m.ManageServices) },
  { path: 'manage-bookings', canActivate: [approvedGuard], loadComponent: () => import('./pages/manage-bookings').then(m => m.ManageBookings) },
  { path: 'rentals', canActivate: [approvedGuard], loadComponent: () => import('../rentals/pages/rental-management').then(m => m.RentalManagement) },
  { path: 'availability', canActivate: [approvedGuard], loadComponent: () => import('../rentals/pages/rental-management').then(m => m.RentalManagement), data: { calendar: true } },

];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class SellerRoutingModule {}
