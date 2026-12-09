import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { approvedGuard } from '@core/auth/auth.guard';
import { MyCompany } from './pages/my-company/my-company';
import { SellerHome } from './pages/seller-home/seller-home';
import { ManageProductsComponent } from './pages/manage-products/manage-products';
import { InventoryManagementComponent } from './pages/inventory-management/inventory-management';

const routes: Routes = [
  { path: 'company', component: MyCompany },
  { path: 'home', component: SellerHome, canActivate: [approvedGuard] },
  { path: '', redirectTo: 'manage-products', pathMatch: 'full' },
  { path: 'manage-products', component: ManageProductsComponent, canActivate: [approvedGuard] },
  { path: 'inventory-management', component: InventoryManagementComponent, canActivate: [approvedGuard] },
  { path: 'rentals', canActivate: [approvedGuard], loadComponent: () => import('../rentals/pages/rental-management').then(m => m.RentalManagement) },
  { path: 'availability', canActivate: [approvedGuard], loadComponent: () => import('../rentals/pages/rental-management').then(m => m.RentalManagement), data: { calendar: true } },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class SellerRoutingModule {}
