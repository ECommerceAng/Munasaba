import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { ManageProductsComponent } from './pages/manage-products/manage-products';
import { InventoryManagementComponent } from './pages/inventory-management/inventory-management';

const routes: Routes = [
  { path: '', redirectTo: 'manage-products', pathMatch: 'full' },
  { path: 'manage-products', component: ManageProductsComponent },
  { path: 'inventory-management', component: InventoryManagementComponent },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class SellerRoutingModule {}
