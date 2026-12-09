import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { ManageProductsComponent } from './pages/manage-products/manage-products';
import { InventoryManagementComponent } from './pages/inventory-management/inventory-management';

const routes: Routes = [
  { path: '', redirectTo: 'manage-products', pathMatch: 'full' },
  { path: 'manage-products', component: ManageProductsComponent },
  { path: 'inventory-management', component: InventoryManagementComponent },
  { path: 'rentals', loadComponent: () => import('../rentals/pages/rental-management').then(m => m.RentalManagement) },
  { path: 'availability', loadComponent: () => import('../rentals/pages/rental-management').then(m => m.RentalManagement), data: { calendar: true } },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class SellerRoutingModule {}
